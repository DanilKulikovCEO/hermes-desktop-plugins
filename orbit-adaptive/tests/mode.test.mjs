import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, ctx, next) {
    if (id === "react" || id === "react/jsx-runtime" || id === "@hermes/plugin-sdk")
      return { shortCircuit: true, url: new URL("./sdk.mjs", import.meta.url).href };
    return next(id, ctx);
  },
});
const { default: plugin, applyMode, choose } = await import("../desktop/plugin.js");
test("new registration starts off; selection changes what the composer sends", () => {
  const entries = {};
  plugin.register({
    register(c) {
      entries[c.area] = c;
    },
  });
  const send = entries["composer.middleware"].data.handler;
  const draft = { text: "Сделай кнопку" };
  assert.equal(send(draft), draft);
  const ui = entries["composer.actions"].render();
  const control = ui.type(ui.props);
  control.props.onChange({ target: { value: "Auto" } });
  assert.match(send(draft).text, /Orbit:Build/);
  control.props.onChange({ target: { value: "Off" } });
  assert.equal(send(draft), draft);
});
test("manual choices preserve visible text, attachments and prior notes", () => {
  const d = { text: "Пример\nпредыдущая заметка", userText: "Пример", attachments: [{ id: 1 }] };
  for (const mode of ["Fast", "Balanced", "Deep", "Audit", "Creative", "Build", "Economy"]) {
    const out = applyMode(d, mode);
    assert.ok(out.text.startsWith(d.text + "\n"));
    assert.ok(out.text.includes("Orbit:" + mode));
    assert.equal(out.userText, d.userText);
    assert.equal(out.attachments, d.attachments);
    assert.equal(applyMode(out, mode), out);
  }
  assert.equal(d.text, "Пример\nпредыдущая заметка");
});
test("commands, blank, unknown mode, rewritten or exact prompts pass through", () => {
  for (const d of [
    { text: "  /model abc" },
    { text: "!ls" },
    { text: " " },
    { text: "rewritten", userText: "original" },
    { text: "Ответь только JSON" },
    { text: "Return only code" },
  ])
    assert.equal(applyMode(d, "Build"), d);
  const d = { text: "hello" };
  assert.equal(applyMode(d, "constructor"), d);
});
test("Auto: intent over length, no extra tokens for neutral requests", () => {
  for (const [text, mode] of [
    ["Сделай ревью кода", "Audit"],
    ["Придумай интерфейс", "Creative"],
    ["Исправь баг", "Build"],
    ["Сравни подходы", "Deep"],
    ["Кратко объясни", "Fast"],
    ["минимум токенов", "Economy"],
    ["Review the code", "Audit"],
    ["Design a logo", "Creative"],
    ["fix a typo", "Build"],
    ["Привет", "Balanced"],
  ])
    assert.equal(choose(text), mode, text);
  const d = { text: "Привет" };
  assert.equal(applyMode(d, "Auto"), d);
});
test("specific intents, exact output, mixed requests and single message override", () => {
  for (const [text, mode] of [
    ["Сделай сравнение баз данных", "Deep"],
    ["Сделай кратко", "Fast"],
    ["Как исправить баг?", "Deep"],
    ["Не исправляй, только проверь код", "Audit"],
    ["Объясни, как работает Build", "Balanced"],
    ["Исправь баг и проверь код", "Build"],
    ["Подумай над архитектурой", "Deep"],
    ["Сделай это", "Balanced"],
  ])
    assert.equal(choose(text), mode, text);
  const d = { text: "[Deep] сравни варианты" };
  assert.match(applyMode(d, "Fast").text, /Orbit:Deep/);
  assert.equal(applyMode(d, "Off"), d);
  for (const text of ["Только JSON", "JSON only", "только код", "строго CSV", "/help", "!ls"]) {
    const d = { text };
    assert.equal(applyMode(d, "Audit"), d);
  }
});
test("effort is explicitly session scoped; readback and owner/busy guards", async () => {
  const { setEffort } = await import("../desktop/plugin.js");
  const atom = (v) => ({ get: () => v });
  const calls = [];
  const api = {
    state: {
      profile: atom("p"),
      connectionId: atom("local"),
      focusedSessionOwner: atom({ profile: "p", connectionId: "local" }),
      focusedSessionId: atom("s"),
      busy: atom(false),
    },
    request: async (m, p) => {
      calls.push([m, p]);
      return { value: "low" };
    },
  };
  assert.equal(await setEffort(api, "low"), true);
  assert.deepEqual(
    calls.map((x) => x[0]),
    ["config.set", "config.get"],
  );
  assert.deepEqual(calls[0][1], {
    key: "reasoning",
    value: "low",
    scope: "session",
    session_id: "s",
  });
  assert.equal(await setEffort(api, "high"), false);
  const n = calls.length;
  for (const change of [
    { busy: atom(true) },
    { focusedSessionId: atom(null) },
    { profile: atom("other") },
    { connectionId: atom("remote") },
  ])
    assert.equal(await setEffort({ ...api, state: { ...api.state, ...change } }, "medium"), false);
  assert.equal(calls.length, n);
});
test("short hints preserve request priority and checks", () => {
  for (const m of ["Fast", "Balanced", "Deep", "Audit", "Creative", "Build", "Economy"]) {
    const hint = applyMode({ text: "x" }, m).text.slice(1);
    assert.ok(hint.length <= 93, m);
    assert.match(hint, /Request first/);
    if (["Build", "Economy"].includes(m)) assert.match(hint, /verify/);
  }
});
test("TokenLens follows focused chat, no stale or invented counters", async () => {
  const entries = {};
  plugin.register({
    register(c) {
      entries[c.area] = c;
    },
  });
  assert.ok(entries["statusBar.left"]);
  const { lensRows } = await import("../desktop/plugin.js");
  assert.equal(lensRows(null).length, 0);
  const rows = Object.fromEntries(
    lensRows(
      {
        calls: 2,
        total: 80,
        input: 0,
        output: 40,
        cache_hit_pct: 0,
        context_percent: 85,
        context_estimated: true,
      },
      { total: 50, calls: 1 },
    ),
  );
  assert.equal(rows["Since mark"], "+30");
  assert.equal(rows["Cache"], "0%");
  assert.equal(rows["Context"], "≈85%");
  assert.deepEqual(lensRows({ total: -1, output: NaN, cache_hit_pct: 101, input: "3" }), []);
  assert.ok(
    !Object.fromEntries(lensRows({ total: 1, calls: 0 }, { total: 2, calls: 2 }))["Since mark"],
  );
});
