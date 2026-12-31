import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(id, ctx, next) {
    if (id === "react/jsx-runtime" || id === "@hermes/plugin-sdk")
      return { shortCircuit: true, url: new URL("./sdk.mjs", import.meta.url).href };
    return next(id, ctx);
  },
});
const { default: plugin, parse } = await import("../desktop/plugin.js");
const entries = {};
plugin.register({
  register(c) {
    entries[c.area] = c.data;
  },
});
const send = entries["composer.middleware"].handler;
const card = entries["transcript.directives"];
test("opt in only, composes with existing notes without mutation", () => {
  for (const text of [
    "Привет",
    "/model Prism:",
    "призма",
    "Prism:",
    "Prism: ответь только JSON",
    "объясни Prism: код",
  ]) {
    const d = { text };
    assert.equal(send(d), d);
  }
  for (const text of ["Призма: сравни", "Prism: результат"]) {
    const d = { userText: text, text: text + "\n[Orbit:Deep]", attachments: [{}] };
    const out = send(d);
    assert.ok(out.text.startsWith(d.text));
    assert.match(out.text, /::orbit-prism/);
    assert.equal(out.userText, text);
    assert.equal(out.attachments, d.attachments);
    assert.equal(send(out), out);
  }
});
const base = { title: "Тесты", summary: "Демонстрация" };
test("result, two options and bounded percentage bars", () => {
  assert.equal(card.name, "orbit-prism");
  assert.equal(parse(base).kind, "result");
  assert.equal(parse({ ...base, options: "A:быстро|B:дёшево" }).rows.length, 2);
  assert.deepEqual(parse({ ...base, bars: "X:0|Y:100" }).rows, [
    ["X", 0],
    ["Y", 100],
  ]);
});
test("invalid data is shown as plain text, never an invented success", () => {
  for (const extra of [
    { summary: "" },
    { title: "a".repeat(101) },
    { options: "A:one" },
    { bars: "A:101" },
    { bars: "A:-1" },
    { bars: "A:" },
    { bars: "A:1", options: "X:x|Y:y" },
    { onclick: "code" },
    { bars: "A:1|B:2|C:3|D:4|E:5|F:6|G:7" },
  ]) {
    const attrs = { ...base, ...extra };
    assert.equal(parse(attrs), null);
    assert.equal(card.render({ attrs, source: "raw" }), "raw");
  }
});
test("untrusted content is React text only", () => {
  const html = "<img src=x onerror=alert(1)>";
  const tree = card.render({ attrs: { ...base, details: html }, source: "raw" });
  assert.ok(JSON.stringify(tree).includes(html));
  assert.ok(!JSON.stringify(tree).includes("dangerouslySetInnerHTML"));
});
test("strict output bypass and fractional bars without changing values", () => {
  for (const text of ["Призма: только JSON", "Prism: JSON only", "Призма: строго CSV"]) {
    const d = { text };
    assert.equal(send(d), d);
  }
  assert.deepEqual(parse({ ...base, bars: "RAM:12,5|CPU:99.99" }).rows, [
    ["RAM", 12.5],
    ["CPU", 99.99],
  ]);
  for (const bad of ["101.1", "100.01", "NaN", "-1", "1e2"])
    assert.equal(parse({ ...base, bars: "X:" + bad }), null);
});
test("Prism format hint stays compact", () => {
  const d = { text: "Призма: итог" };
  const extra = send(d).text.slice(d.text.length);
  assert.ok(extra.length <= 300);
  assert.match(extra, /options=/);
  assert.match(extra, /bars=/);
});
