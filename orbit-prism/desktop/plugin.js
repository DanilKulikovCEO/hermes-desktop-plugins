import { COMPOSER_AREAS, TRANSCRIPT_DIRECTIVE_AREA } from "@hermes/plugin-sdk";
import { jsx } from "react/jsx-runtime";

const instruction =
  '[Prism] Standalone, no fence: ::orbit-prism{title="Title" summary="Result" details="Details"}. Optional details. Add options="A:text|B:text" or bars="X:12.5|Y:80" (up to 6 known percentages, 0-100). No quotes, braces or line breaks inside values.';
function prepare(draft) {
  const text = draft.userText ?? draft.text;
  if (!/^\s*(?:prism|призма):\s*\S/iu.test(text) || !draft.text.startsWith(text)) return draft;
  if (
    draft.text.includes("\n[Prism]") ||
    /(?:ответь|верни|выведи) (?:только|строго|ровно)|(?:return|reply|output) (?:only|exactly)|без пояснений|(?:только|строго)\s+(?:json|csv|xml|yaml|код|число|команд)|(?:json|csv|xml|yaml|code) only/iu.test(
      text,
    )
  )
    return draft;
  return { ...draft, userText: text, text: draft.text + "\n\n" + instruction };
}

const limits = new Map([
  ["title", 100],
  ["summary", 360],
  ["details", 600],
  ["options", 800],
  ["bars", 360],
]);
export function parse(attrs) {
  if (!attrs || !attrs.title || !attrs.summary || (attrs.options && attrs.bars)) return null;
  for (const [k, v] of Object.entries(attrs)) {
    if (!limits.has(k) || typeof v !== "string" || !v.trim() || v.length > limits.get(k))
      return null;
  }
  const kind = attrs.options ? "options" : attrs.bars ? "bars" : "result";
  const rows = [];
  if (kind !== "result") {
    for (const item of attrs[kind].split("|")) {
      const split = item.indexOf(":");
      const label = item.slice(0, split).trim(),
        value = item.slice(split + 1).trim();
      if (split < 1 || !label || label.length > 60 || !value || rows.length >= 6) return null;
      if (kind === "bars" && !/^(?:100(?:[.,]0{1,2})?|(?:[1-9]?\d)(?:[.,]\d{1,2})?)$/.test(value))
        return null;
      rows.push([label, kind === "bars" ? Number(value.replace(",", ".")) : value]);
    }
    if (kind === "options" && rows.length < 2) return null;
  }
  return { kind, rows };
}

const accent = "var(--ui-accent)",
  stroke = "var(--ui-stroke-secondary)";
const tinted = `color-mix(in srgb, ${accent} 6%, transparent)`;
const labels = { result: "Result", options: "Comparison", bars: "Metrics" };
function render({ attrs, source }) {
  const data = parse(attrs);
  if (!data) return source;
  const { kind, rows } = data;
  return jsx("section", {
    "aria-label": `Prism · ${attrs.title}`,
    style: {
      border: `1px solid ${stroke}`,
      borderRadius: 14,
      padding: "14px 16px",
      margin: "8px 0",
      background: `linear-gradient(120deg, ${tinted}, transparent)`,
      overflowWrap: "anywhere",
      lineHeight: 1.5,
    },
    children: [
      jsx(
        "div",
        {
          style: { fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: accent },
          children: `◇ PRISM   /   ${labels[kind]}`,
        },
        "brand",
      ),
      jsx(
        "div",
        { style: { fontSize: 17, fontWeight: 600, marginTop: 4 }, children: attrs.title },
        "heading",
      ),
      jsx(
        "div",
        { style: { color: "var(--ui-text-secondary)", marginTop: 3 }, children: attrs.summary },
        "summary",
      ),
      rows.length > 0 &&
        jsx(
          "div",
          {
            style: {
              display: "grid",
              gap: 10,
              marginTop: 12,
              gridTemplateColumns:
                kind === "options"
                  ? "repeat(auto-fit,minmax(min(100%,165px),1fr))"
                  : "minmax(0,1fr)",
            },
            children: rows.map(([name, value], i) =>
              kind === "options"
                ? jsx(
                    "div",
                    {
                      style: {
                        border: `1px solid ${stroke}`,
                        borderRadius: 9,
                        padding: "8px 10px",
                        minWidth: 0,
                      },
                      children: [
                        jsx("strong", { children: name }, "title"),
                        jsx("div", { style: { fontSize: 13 }, children: value }, "body"),
                      ],
                    },
                    i,
                  )
                : jsx(
                    "div",
                    {
                      children: [
                        jsx(
                          "div",
                          {
                            style: {
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 10,
                              fontSize: 13,
                            },
                            children: [name, jsx("strong", { children: `${value}%` }, "n")],
                          },
                          "line",
                        ),
                        jsx(
                          "div",
                          {
                            "aria-hidden": true,
                            style: { background: stroke, borderRadius: 6, height: 6, marginTop: 4 },
                            children: jsx("div", {
                              style: {
                                height: "100%",
                                width: `${value}%`,
                                background: accent,
                                borderRadius: 6,
                              },
                            }),
                          },
                          "track",
                        ),
                      ],
                    },
                    i,
                  ),
            ),
          },
          "rows",
        ),
      attrs.details &&
        jsx(
          "details",
          {
            style: { borderTop: `1px solid ${stroke}`, marginTop: 12, paddingTop: 8, fontSize: 13 },
            children: [
              jsx(
                "summary",
                { style: { cursor: "pointer", fontWeight: 500 }, children: "Details" },
                "toggle",
              ),
              jsx("div", { style: { marginTop: 6 }, children: attrs.details }, "detail"),
            ],
          },
          "more",
        ),
    ],
  });
}
export default {
  id: "orbit-prism",
  name: "Orbit · Prism",
  defaultEnabled: false,
  register(ctx) {
    ctx.register({
      id: "card",
      area: TRANSCRIPT_DIRECTIVE_AREA,
      data: { name: "orbit-prism", render },
    });
    ctx.register({ id: "request", area: COMPOSER_AREAS.middleware, data: { handler: prepare } });
  },
};
