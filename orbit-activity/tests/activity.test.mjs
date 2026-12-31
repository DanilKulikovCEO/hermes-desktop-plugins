import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@hermes/plugin-sdk") {
      return { url: new URL("./stubs/plugin-sdk.mjs", import.meta.url).href, shortCircuit: true };
    }
    if (specifier === "react") {
      return { url: new URL("./stubs/react.mjs", import.meta.url).href, shortCircuit: true };
    }
    if (specifier === "react/jsx-runtime") {
      return { url: new URL("./stubs/jsx-runtime.mjs", import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const plugin = (await import("../desktop/plugin.js")).default;
const { createActivityStore, renderPanel, MAX_CALLS, MAX_SESSIONS } =
  await import("../desktop/plugin.js");
const { __setFocus } = await import("./stubs/plugin-sdk.mjs");

const FOCUS = { profile: "default", sessionId: "s1" };

function start(store, id, name, focus = FOCUS) {
  store.handleEvent(
    { type: "tool.start", session_id: focus.sessionId, payload: { tool_id: id, name } },
    focus,
  );
}

function complete(store, id, payload = {}, focus = FOCUS) {
  store.handleEvent(
    {
      type: "tool.complete",
      session_id: focus.sessionId,
      payload: { tool_id: id, name: "tool", ...payload },
    },
    focus,
  );
}

function textOf(node) {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (typeof node === "object" && node.props) return textOf(node.props.children);
  return "";
}

function find(node, predicate) {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, predicate);
      if (hit) return hit;
    }
    return null;
  }
  if (predicate(node)) return node;
  return find(node.props?.children, predicate);
}

test("registers a collapsible status control through the public SDK", () => {
  assert.equal(plugin.id, "orbit-activity");

  const registrations = [];
  const disposers = [];
  let eventListener = null;
  let disposed = false;

  const ctx = {
    register(contribution) {
      registrations.push(contribution);
      return () => {};
    },
    onEvent(type, listener) {
      assert.equal(type, "*");
      eventListener = listener;
      return () => {
        disposed = true;
      };
    },
    onDispose(fn) {
      disposers.push(fn);
    },
  };

  plugin.register(ctx);

  assert.equal(registrations.length, 1);
  const pane = registrations[0];
  assert.equal(pane.area, "statusBar.left");
  assert.equal(pane.data, undefined);
  assert.equal(registrations.length, 1);
  assert.equal(typeof pane.render, "function");
  assert.equal(typeof eventListener, "function");
  assert.equal(disposers.length, 1);

  const component = pane.render();
  const tree = component.type(component.props);
  assert.match(textOf(tree), /Tool activity/);
  assert.ok(find(tree, (node) => node.type === "button" && node.props["aria-expanded"] === false));

  for (const dispose of disposers) dispose();
  assert.equal(disposed, true);
});

test("shows a running call and a completed call without inventing success", () => {
  const store = createActivityStore();
  store.handleEvent({ type: "message.start", session_id: "s1", payload: {} }, FOCUS);
  start(store, "t1", "read_file");

  let snap = store.getSnapshot("default", "s1");
  assert.equal(snap.turn.status, "running");
  assert.equal(snap.turn.summary.running, 1);
  assert.equal(snap.turn.calls[0].status, "running");

  complete(store, "t1", { name: "read_file", result: { success: true }, duration_s: 1.2 });

  snap = store.getSnapshot("default", "s1");
  assert.equal(snap.turn.summary.running, 0);
  assert.equal(snap.turn.calls[0].status, "done");
  assert.equal(snap.turn.calls[0].durationS, 1.2);
  assert.equal(snap.turn.summary.errors, 0);

  const rendered = textOf(renderPanel(snap, true, () => {}));
  assert.match(rendered, /completed/);
  assert.doesNotMatch(rendered, /success/i);
  assert.doesNotMatch(JSON.stringify(snap), /success|result|args|output/i);
});
test("parallel calls, repeated events, observed failures and missing results", () => {
  const s = createActivityStore();
  start(s, "a", "terminal");
  start(s, "b", "terminal");
  start(s, "b", "terminal");
  complete(s, "b", { result: { exit_code: 1, output: "PRIVATE" } });
  complete(s, "b");
  const snap = () => s.getSnapshot("default", "s1");
  assert.equal(snap().turn.summary.errors, 1);
  assert.equal(snap().turn.summary.running, 1);
  assert.equal(snap().turn.calls.length, 2);
  assert.match(textOf(renderPanel(snap(), true, () => {})), /Terminal ×2/);
  s.handleEvent({ type: "message.complete", session_id: "s1" }, FOCUS);
  assert.equal(snap().turn.summary.running, 0);
  assert.equal(snap().turn.calls[0].status, "unknown");
  assert.ok(!JSON.stringify(snap()).includes("PRIVATE"));
  s.handleEvent({ type: "message.start", session_id: "s1" }, FOCUS);
  assert.equal(snap().turn.calls.length, 0);
});

test("separates sources, ignores replay and stale delivery, bounds history", () => {
  const s = createActivityStore();
  const e = {
    type: "tool.start",
    session_id: "s1",
    payload: { tool_id: "t", name: "terminal" },
    seq: 3,
  };
  for (const extra of [
    { profile: "other" },
    { connectionId: "remote" },
    { session_id: "s2" },
    { replayed: true },
  ])
    s.handleEvent({ ...e, ...extra }, FOCUS);
  assert.equal(s.getSnapshot("default", "s1").turn.calls.length, 0);
  s.handleEvent(e, FOCUS);
  s.handleEvent({ type: "message.start", session_id: "s1", seq: 2 }, FOCUS);
  assert.equal(s.getSnapshot("default", "s1").turn.calls.length, 1);
  for (let i = 0; i < MAX_CALLS + 5; i++) start(s, String(i), "terminal");
  assert.equal(s.getSnapshot("default", "s1").turn.calls.length, MAX_CALLS);
  for (let i = 0; i < MAX_SESSIONS; i++)
    start(s, "t", "terminal", { profile: "p" + i, sessionId: "s1" });
  assert.equal(s.getSnapshot("default", "s1").turn.calls.length, 0);
});

test("evicts a completed call on overflow instead of an active one", () => {
  const s = createActivityStore();
  for (let i = 0; i < MAX_CALLS; i++) start(s, String(i), "terminal");
  complete(s, "0", { result: { success: true } });
  start(s, "extra", "terminal");
  const turn = s.getSnapshot("default", "s1").turn;
  assert.equal(turn.calls.length, MAX_CALLS);
  assert.equal(turn.truncated, true);
  assert.equal(
    turn.calls.some((c) => c.id === "0"),
    false,
  );
  assert.equal(
    turn.calls.some((c) => c.id === "extra"),
    true,
  );
  assert.equal(turn.summary.running, MAX_CALLS);
});

test("treats result.is_error as a failure and renders unknown/gap counters", () => {
  const s = createActivityStore();
  start(s, "e", "terminal");
  complete(s, "e", { result: { is_error: true } });
  assert.equal(s.getSnapshot("default", "s1").turn.calls[0].status, "error");
  assert.equal(s.getSnapshot("default", "s1").turn.summary.errors, 1);

  start(s, "u", "terminal");
  s.handleEvent({ type: "message.complete", session_id: "s1" }, FOCUS);
  let turn = s.getSnapshot("default", "s1").turn;
  assert.equal(turn.summary.unknown, 1);
  assert.match(textOf(renderPanel(s.getSnapshot("default", "s1"), false, () => {})), /unknown 1/);

  s.handleEvent({ type: "message.start", session_id: "s1" }, FOCUS);
  start(s, "g", "terminal");
  s.handleEvent({ type: "session.replay_gap", session_id: "s1" }, FOCUS);
  turn = s.getSnapshot("default", "s1").turn;
  assert.equal(turn.status, "gap");
  assert.equal(turn.calls.at(-1).status, "unknown");
  assert.match(textOf(renderPanel(s.getSnapshot("default", "s1"), false, () => {})), /event gap/);
});
test("active first call survives bounded history; a gap without calls is visible", () => {
  const s = createActivityStore();
  s.handleEvent({ type: "session.replay_gap", session_id: "s1" }, FOCUS);
  assert.match(textOf(renderPanel(s.getSnapshot("default", "s1"), false, () => {})), /event gap/);
  start(s, "long", "terminal");
  for (let i = 0; i < MAX_CALLS; i++) {
    start(s, String(i), "terminal");
    complete(s, String(i));
  }
  assert.equal(s.getSnapshot("default", "s1").turn.calls[0].id, "long");
});
function invoke(s, id, name, args) {
  s.handleEvent(
    { type: "tool.start", session_id: "s1", payload: { tool_id: id, name, args } },
    FOCUS,
  );
}
const panelText = (s, open = false) =>
  textOf(renderPanel(s.getSnapshot("default", "s1"), open, () => {}));
test("current stage, parallel calls, history and reset", () => {
  const s = createActivityStore();
  invoke(s, "a", "terminal", { command: "cd web && npm ci" });
  assert.match(panelText(s), /Now: Installing dependencies · web/);
  invoke(s, "b", "terminal", { command: "uv run pytest tests/auth/test_login.py::test_logout -q" });
  assert.match(panelText(s), /Testing · auth\/test_login.py → test_logout/);
  assert.match(panelText(s), /Installing dependencies/);
  complete(s, "b");
  assert.doesNotMatch(panelText(s), /Testing/);
  assert.match(panelText(s, true), /Testing/);
  complete(s, "a");
  assert.doesNotMatch(panelText(s), /Now:/);
  s.handleEvent({ type: "message.start", session_id: "s1" }, FOCUS);
  assert.doesNotMatch(panelText(s, true), /test_logout/);
});
test("file block + symbol for targeted edits, no command, code or absolute path retained", () => {
  const s = createActivityStore();
  invoke(s, "a", "patch", {
    path: "/home/PRIVATE/app/auth/login.py",
    new_string: 'async def validate_token(user):\n  return "PRIVATE"',
  });
  invoke(s, "b", "patch", {
    path: "src/ui/Login.tsx",
    new_string: "export const LoginForm = () => <div>PRIVATE</div>",
  });
  assert.match(panelText(s, true), /auth\/login.py → validate_token/);
  assert.match(panelText(s, true), /ui\/Login.tsx → LoginForm/);
  invoke(s, "c", "terminal", { command: 'echo "npm test PRIVATE"' });
  invoke(s, "d", "read_file", { path: "/home/PRIVATE/.env" });
  assert.doesNotMatch(
    JSON.stringify(s.getSnapshot("default", "s1")),
    /PRIVATE|\.env|npm test|return|<div>/,
  );
  assert.doesNotMatch(panelText(s, true), /Testing/);
});
test("common toolchains and multi-command work, not a fictional current substep", () => {
  for (const [command, label] of [
    ["npm run build", "Building"],
    ["pnpm exec playwright test", "Testing"],
    ["python3 -m pip install .", "Installing dependencies"],
    ["uv run ruff check .", "Checking code"],
    ["git diff", "Reviewing changes"],
    ["npm ci && npm test", "Installing dependencies → Testing"],
  ]) {
    const s = createActivityStore();
    invoke(s, "a", "terminal", { command });
    assert.ok(panelText(s).includes(label), command);
  }
});
