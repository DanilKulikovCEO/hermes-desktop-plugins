import { useState, useEffect } from "react";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  host,
  atom,
  useValue,
  COMPOSER_AREAS,
} from "@hermes/plugin-sdk";
import { jsx } from "react/jsx-runtime";

const hints = {
  Off: "No hint",
  Auto: "Choose locally from prompt text",
  Fast: "Be brief; handle simple work directly.",
  Balanced: "Result first, then key details.",
  Deep: "Compare risks using primary sources. Justify choices.",
  Build: "Inspect code, make minimal edits and verify.",
  Audit: "Rank defects with evidence. No unrequested edits.",
  Creative: "Give varied ideas with examples.",
  Economy: "Read selectively, verify, be brief. Avoid extra agents.",
};
const rules = [
  [
    "Audit",
    /(?:^|\s)(?:ревью|аудит|найди (?:ошиб|баг)|review\b|audit\b|не (?:правь|исправляй|меняй))/,
  ],
  ["Economy", /эконом(?:ь|ия) токен|минимум токенов|save tokens/],
  ["Creative", /(?:^|\s)(?:придумай|набросай|предложи идеи|brainstorm\b|design a logo)/],
  [
    "Deep",
    /(?:^|\s)(?:сравни|сравнение|проанализируй|обоснуй|подробно|как исправить|compare\b|analy[sz]e\b)/,
  ],
  ["Build", /(?:^|\s)(?:реализуй|исправь|добавь|напиши код|почини|implement\b|fix\b)|^build\b/],
  ["Audit", /проверь код|проверь безопасность/],
  ["Deep", /архитектур/],
  ["Fast", /(?:^|\s)(?:кратко|коротко|в двух словах|briefly\b|tl;dr)/],
  ["Build", /(?:^|\s)сделай\s+(?!это(?:\s|$|[.!]))\S/],
];
export function choose(text) {
  const head = text
    .slice(0, 512)
    .toLowerCase()
    .split("```")[0]
    .replace(/^\s*(?:prism|призма):\s*/, "");
  return rules.find(([, pattern]) => pattern.test(head))?.[0] ?? "Balanced";
}

export function applyMode(draft, mode) {
  if (mode === "Off" || !Object.hasOwn(hints, mode)) return draft;
  const typed = draft.userText ?? draft.text;
  if (typeof typed !== "string" || !draft.text.startsWith(typed)) return draft;
  const head = typed.trimStart();
  if (
    !head ||
    /^[!/]/.test(head) ||
    /(?:ответь|верни|выведи) (?:только|строго|ровно)|(?:return|reply|output) (?:only|exactly)|без пояснений|(?:только|строго)\s+(?:json|csv|xml|yaml|код|число|команд)|(?:json|csv|xml|yaml|code) only/iu.test(
      head,
    )
  )
    return draft;
  if (draft.text.includes("\n[Orbit:")) return draft;
  const match =
    /^(?:(?:призма|prism):\s*)?\[(fast|balanced|deep|build|audit|creative|economy|off)\]\s+/iu.exec(
      head,
    );
  const override =
    match && Object.keys(hints).find((k) => k.toLowerCase() === match[1].toLowerCase());
  if (override === "Off") return draft;
  const selected = override || (mode === "Auto" ? choose(head) : mode);
  if (!override && mode === "Auto" && selected === "Balanced") return draft;
  const note = `[Orbit:${selected}] Request first: ${hints[selected]}`;
  return { ...draft, userText: typed, text: `${draft.text}\n\n${note}` };
}

// Only a deliberate menu action changes reasoning. Never infer the target from a draft.
const levels = {
  Fast: "low",
  Economy: "low",
  Balanced: "medium",
  Build: "medium",
  Creative: "medium",
  Audit: "high",
  Deep: "high",
};
export async function setEffort(api, value) {
  if (!["low", "medium", "high"].includes(value)) return false;
  const s = api.state,
    id = s.focusedSessionId.get(),
    owner = s.focusedSessionOwner.get();
  const same = () =>
    id &&
    s.focusedSessionId.get() === id &&
    !s.busy.get() &&
    owner?.profile &&
    owner.profile === s.profile.get() &&
    owner.connectionId === s.connectionId.get() &&
    owner.profile === s.focusedSessionOwner.get()?.profile &&
    owner.connectionId === s.focusedSessionOwner.get()?.connectionId;
  if (!same()) return false;
  const params = { key: "reasoning", session_id: id };
  try {
    const result = await api.request("config.set", { ...params, value, scope: "session" }, 5000);
    if (!same() || result?.value !== value) return false;
    const check = await api.request("config.get", params, 5000);
    return !!same() && check?.value === value;
  } catch {
    return false;
  }
}

function Switcher({ mode, pending }) {
  const value = useValue(mode);
  const waiting = useValue(pending);
  return jsx("select", {
    disabled: waiting,
    "aria-label": "Orbit · Window mode",
    value,
    title: `All chats in this window · ${hints[value]}`,
    style: {
      background: "transparent",
      border: "1px solid var(--ui-stroke-secondary)",
      borderRadius: 8,
      fontSize: 12,
      padding: "3px 6px",
      cursor: "pointer",
      maxWidth: 112,
      color: value === "Off" ? "var(--ui-text-secondary)" : "var(--ui-accent)",
    },
    onChange: async (event) => {
      const key = event.target.value;
      if (pending.get()) return;
      if (Object.hasOwn(hints, key)) return mode.set(key);
      if (!key.startsWith("effort:")) return;
      const level = key.slice(7);
      pending.set(true);
      try {
        const ok = await setEffort(host, level);
        host.notify(
          ok
            ? { kind: "info", message: `Orbit · Chat reasoning effort: ${level}` }
            : {
                kind: "error",
                message: "Not confirmed. Check /reasoning in the active idle chat.",
              },
        );
      } finally {
        pending.set(false);
      }
    },
    children: [
      ...Object.keys(hints).map((key) =>
        jsx(
          "option",
          {
            value: key,
            title: hints[key],
            children: key === "Off" ? "◌ Off" : `◉ ${key}`,
          },
          key,
        ),
      ),
      jsx(
        "optgroup",
        {
          label: "Change active chat reasoning effort",
          children: ["low", "medium", "high"].map((level) =>
            jsx(
              "option",
              {
                value: `effort:${level}`,
                children: `Chat: ${level}${levels[value] === level ? " · suggested" : ""}`,
              },
              level,
            ),
          ),
        },
        "effort",
      ),
    ],
  });
}

const count = (n) => Number.isSafeInteger(n) && n >= 0;
const fmt = (n) => n.toLocaleString("en-US");
const validMark = (u, b) =>
  count(b?.total) &&
  count(u?.total) &&
  u.total >= b.total &&
  (!count(b.calls) || (count(u.calls) && u.calls >= b.calls));

export function lensRows(u, mark) {
  if (!u) return [];
  const rows = [];
  if (validMark(u, mark)) rows.push(["Since mark", `+${fmt(u.total - mark.total)}`]);
  for (const [label, key] of [
    ["Total", "total"],
    ["Input", "input"],
    ["Output", "output"],
    ["API calls", "calls"],
    ["Compressions", "compressions"],
  ]) {
    if (count(u[key])) rows.push([label, fmt(u[key])]);
  }
  for (const [label, n, approx] of [
    ["Cache", u.cache_hit_pct, false],
    ["Context", u.context_percent, u.context_estimated],
  ]) {
    if (Number.isFinite(n) && n >= 0 && n <= 100) rows.push([label, `${approx ? "≈" : ""}${n}%`]);
  }
  return rows;
}

function Lens({ mode }) {
  const s = host.state,
    id = useValue(s.focusedSessionId),
    owner = useValue(s.focusedSessionOwner);
  const profile = useValue(s.focusedSessionProfile),
    connection = useValue(s.connectionId);
  const u = useValue(s.focusedUsage),
    selected = useValue(mode);
  // Remount on focus change: never compare counters between chats or connections.
  return id
    ? jsx(
        Meter,
        { mode, selected, u },
        JSON.stringify([owner?.connectionId ?? connection, owner?.profile ?? profile, id]),
      )
    : null;
}

function Meter({ mode, selected, u }) {
  const [mark, setMark] = useState(null);
  useEffect(() => {
    if (mark && !validMark(u, mark)) setMark(null);
  }, [u, mark]);
  const rows = lensRows(u, mark);
  const button = {
    border: "1px solid var(--ui-stroke-secondary)",
    borderRadius: 6,
    padding: "4px 8px",
    cursor: "pointer",
  };
  const delta = validMark(u, mark) ? ` +${fmt(u.total - mark.total)}` : "";
  return jsx(Popover, {
    children: [
      jsx(
        PopoverTrigger,
        {
          type: "button",
          "aria-label": "Orbit · TokenLens",
          title: "Active chat token usage",
          style: { cursor: "pointer", fontVariantNumeric: "tabular-nums" },
          children: `Lens${delta}`,
        },
        "trigger",
      ),
      jsx(
        PopoverContent,
        {
          side: "top",
          align: "start",
          style: { width: 264, maxWidth: "90vw", padding: 14, fontSize: 12 },
          children: [
            jsx("strong", { children: "TokenLens · active chat" }, "title"),
            jsx(
              "div",
              {
                style: { margin: "10px 0", fontVariantNumeric: "tabular-nums" },
                children: rows.length
                  ? rows.map(([label, value]) =>
                      jsx(
                        "div",
                        {
                          style: {
                            display: "flex",
                            justifyContent: "space-between",
                            paddingBlock: 2,
                          },
                          children: [
                            jsx("span", { children: label }, "k"),
                            jsx("b", { children: value }, "v"),
                          ],
                        },
                        label,
                      ),
                    )
                  : "No data from Hermes",
              },
              "rows",
            ),
            jsx(
              "button",
              {
                type: "button",
                style: button,
                disabled: !count(u?.total),
                onClick: () => setMark({ total: u.total, calls: u.calls }),
                children: mark ? "Reset mark" : "Start measuring",
              },
              "mark",
            ),
            jsx(
              "p",
              {
                style: { marginBlock: 10, color: "var(--ui-text-secondary)" },
                children: `Window mode: ${selected}. Resets on chat change. Usage, not cost or savings.`,
              },
              "info",
            ),
            jsx(
              "button",
              {
                type: "button",
                style: button,
                disabled: selected === "Economy",
                onClick: () => mode.set("Economy"),
                children: "Economy for this window",
              },
              "economy",
            ),
          ],
        },
        "body",
      ),
    ],
  });
}

export default {
  id: "orbit-adaptive",
  name: "Orbit · Adaptive Mode",
  defaultEnabled: false,
  register(ctx) {
    const mode = atom("Off"),
      pending = atom(false);
    ctx.register({ id: "tokenlens", area: "statusBar.left", render: () => jsx(Lens, { mode }) });
    ctx.register({
      id: "mode",
      area: COMPOSER_AREAS.actions,
      render: () => jsx(Switcher, { mode, pending }),
    });
    ctx.register({
      id: "hint",
      area: COMPOSER_AREAS.middleware,
      data: { handler: (draft) => applyMode(draft, mode.get()) },
    });
  },
};
