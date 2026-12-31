import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { testState, __setFocus } from "./stubs/plugin-sdk.mjs";
const load = createRequire(process.argv[2] + "/package.json");
const { JSDOM } = load("jsdom");
const dom = new JSDOM("<main></main>");
globalThis.window = dom.window;
globalThis.document = window.document;
const { createRoot } = load("react-dom/client");
const { flushSync } = load("react-dom");
const modules = new Map(
  ["react", "react/jsx-runtime"].map((id) => [id, pathToFileURL(load.resolve(id)).href]),
);
registerHooks({
  resolve(id, ctx, next) {
    if (id === "@hermes/plugin-sdk")
      return { shortCircuit: true, url: new URL("./stubs/dom-sdk.mjs", import.meta.url).href };
    if (id === "react" || id === "react/jsx-runtime")
      return { shortCircuit: true, url: modules.get(id) };
    return next(id, ctx);
  },
});
const plugin = (await import("../desktop/plugin.js")).default;
let emit, pane, dispose;
plugin.register({
  register(p) {
    pane = p;
  },
  onEvent(_, fn) {
    emit = fn;
    return () => {
      emit = null;
    };
  },
  onDispose(fn) {
    dispose = fn;
  },
});
const main = document.querySelector("main"),
  root = createRoot(main);
testState.connectionId = { get: () => "local" };
testState.focusedSessionOwner = { get: () => ({ connectionId: "local", profile: "dev" }) };
const focus = (id) => {
  __setFocus("dev", id);
  flushSync(() => root.render(pane.render()));
};
assert.equal(pane.area, "statusBar.left");
focus("a");
const button = main.querySelector("button");
assert.equal(main.querySelector("section"), null);
assert.equal(button.style.whiteSpace, "nowrap");
const send = (type, extra = {}) =>
  flushSync(() =>
    emit({
      type,
      profile: "dev",
      connectionId: "local",
      session_id: "a",
      payload: { tool_id: "t", name: "terminal", args: { secret: "PRIVATE" } },
      ...extra,
    }),
  );
send("message.start");
send("tool.start");
assert.match(main.textContent, /running 1/);
flushSync(() => button.click());
assert.equal(button.getAttribute("aria-expanded"), "true");
assert.match(main.textContent, /Terminal/);
send("message.complete", { connectionId: "remote" });
assert.match(main.textContent, /running 1/);
send("tool.complete", {
  payload: { tool_id: "t", name: "terminal", result: { exit_code: 1, output: "PRIVATE" } },
});
assert.match(main.textContent, /errors 1/);
assert.doesNotMatch(main.innerHTML, /PRIVATE/);
focus("b");
assert.doesNotMatch(main.textContent, /Terminal/);
focus("a");
assert.match(main.textContent, /Terminal/);
flushSync(() => button.click());
assert.doesNotMatch(main.textContent, /Terminal/);
assert.equal(main.querySelector("section"), null);
root.unmount();
dispose();
assert.equal(emit, null);
dom.window.close();
console.log(
  "React DOM: expand, events, source, error, privacy, chat switch, collapse, teardown OK",
);
