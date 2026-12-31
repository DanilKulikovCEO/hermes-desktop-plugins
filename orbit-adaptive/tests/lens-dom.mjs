import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { host } from "./lens-sdk.mjs";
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
      return { shortCircuit: true, url: new URL("./lens-sdk.mjs", import.meta.url).href };
    if (id === "react" || id === "react/jsx-runtime")
      return { shortCircuit: true, url: modules.get(id) };
    return next(id, ctx);
  },
});
const plugin = (await import("../desktop/plugin.js")).default;
const entries = {};
plugin.register({
  register(c) {
    entries[c.area] = c;
  },
});
const root = createRoot(document.querySelector("main"));
const draw = () => flushSync(() => root.render(entries["statusBar.left"].render()));
const body = () => document.body.textContent;
const click = (text) =>
  flushSync(() =>
    [...document.querySelectorAll("button")].find((x) => x.textContent === text).click(),
  );
const send = entries["composer.middleware"].data.handler;
const d = { text: "Пример" };
draw();
assert.match(body(), /No data from/);
assert.equal(send(d), d);
host.state.focusedUsage.set({ calls: 1, total: 120 });
draw();
click("Start measuring");
host.state.focusedUsage.set({ calls: 2, total: 180 });
draw();
assert.match(body(), /Lens \+60/);
click("Economy for this window");
assert.match(send(d).text, /Orbit:Economy/);
assert.equal(send({ text: "/help" }).text, "/help");
host.state.focusedSessionOwner.set({ profile: "other", connectionId: "remote" });
draw();
assert.doesNotMatch(body(), /Since mark/);
click("Start measuring");
host.state.focusedUsage.set({ calls: 1, total: 1 });
draw();
assert.doesNotMatch(body(), /Since mark/);
flushSync(() => root.unmount());
console.log("DOM: no data, delta, Economy delivery, commands, owner isolation, reset, teardown OK");
