import { Popover, PopoverTrigger, PopoverContent, host, useValue } from "@hermes/plugin-sdk";
import { useState, useSyncExternalStore } from "react";
import { jsx } from "react/jsx-runtime";

export const MAX_CALLS = 80;
export const MAX_SESSIONS = 12;
const events = new Set([
  "message.start",
  "message.complete",
  "tool.start",
  "tool.complete",
  "error",
  "session.replay_gap",
]);
const key = (profile, session, source) => JSON.stringify([source ?? null, profile, session]);
const empty = {
  turn: { status: "idle", calls: [], summary: { running: 0, errors: 0, unknown: 0 } },
};
const unknown = (c) => (c.status === "running" ? { ...c, status: "unknown" } : c);

// Derive a short label once per event. Never persist commands, source, paths or stdout.
const clip = (v) => (typeof v === "string" ? v.slice(0, 4096) : "");
const safe = (v) =>
  /^[a-zA-Zа-яА-ЯёЁ_][\wа-яА-ЯёЁ.-]{0,55}$/.test(v) &&
  !/(?:secret|password|credential|private.key|^sk-|^gh[pousr]_)/i.test(v);
const source =
  /\.(?:[cm]?[jt]sx?|pyi?|go|rs|rb|php|vue|svelte|java|swift|kt|sql|css|scss|html|sh|mjs|c|cpp|h|md)$/i;
function fileLabel(path) {
  const parts = clip(path).replaceAll("\\", "/").split("/");
  const file = parts.pop(),
    dir = parts.pop();
  if (
    !file ||
    !safe(file) ||
    !(
      source.test(file) ||
      /^(?:Dockerfile|Makefile|package.json|pyproject.toml|tsconfig.json)$/.test(file)
    )
  )
    return "";
  return dir && safe(dir) && !["Users", "home", "tmp"].includes(parts.at(-1))
    ? `${dir}/${file}`
    : file;
}
function symbol(code) {
  const matches = clip(code).matchAll(
    /^[+ ]*(?:(?:export|default|public|private|async|static) +)*(?:(?:def|function|class|func|fn|interface) +|(?:const|let) +(?=[\w$]+\s*=\s*(?:async\s*)?(?:\([^\n)]*\)|\w+)\s*=>))([A-Za-z_]\w*)/gm,
  );
  const first = matches.next().value?.[1];
  return first && safe(first) && !matches.next().value ? first : "";
}
const phases = [
  [
    /^(?:(?:npm|pnpm|yarn|bun) (?:ci|i|install|add)|(?:uv )?pip3? install|uv (?:sync|add)|poetry install|cargo fetch|go mod download|composer install)\b/,
    "Installing dependencies",
  ],
  [
    /^(?:pytest|unittest|jest|vitest|test|playwright test|node --test|go test|cargo test|make test|gradle test|mvn test|xcodebuild test)\b/,
    "Testing",
  ],
  [
    /^(?:lint|ruff|eslint|prettier|mypy|tsc|typecheck|node --check|py_compile|compileall)\b/,
    "Checking code",
  ],
  [
    /^(?:build|vite build|docker (?:compose )?build|go build|cargo build|make build|xcodebuild build)\b/,
    "Building",
  ],
  [/^git (?:diff|status|show|log)\b/, "Reviewing changes"],
  [/^(?:alembic upgrade|prisma migrate|manage.py migrate)\b/, "Migrating database"],
  [/^(?:dev|start|docker compose up|uvicorn|vite)\b/, "Starting service"],
  [/^(?:rg|grep|find)\b/, "Searching project"],
];
function terminalStage(command, cwd) {
  let dir = clip(cwd).split("/").filter(Boolean).at(-1),
    target = "";
  const stages = new Set();
  for (const raw of clip(command).split(/\s*&&\s*/, 8)) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (/^cd [\w./-]+$/.test(line)) {
      dir = line.slice(3).split("/").filter(Boolean).at(-1);
      continue;
    }
    const cmd = line
      .replace(/^(?:[A-Za-z_]\w*=\S+ )+/, "")
      .replace(
        /^(?:uv run |poetry run |npx |(?:npm|pnpm|yarn|bun) (?:run |exec )?(?!ci\b|install\b|i\b|add\b))/,
        "",
      )
      .replace(/^(?:[\w./-]*\/)?python[\d.]* -m /, "");
    const stage = phases.find(([pattern]) => pattern.test(cmd))?.[1];
    if (!stage) break;
    stages.add(stage);
    if (stage === "Testing") {
      const spec = cmd
        .split(" ")
        .slice(1)
        .find((x) => source.test(x.split("::")[0]));
      const [path, ...ids] = spec?.split("::") ?? [];
      const file = fileLabel(path),
        id = ids.at(-1);
      if (file) target = file + (id && safe(id) ? ` → ${id}` : "");
    }
  }
  if (!stages.size) return "";
  const scope = target || (dir && safe(dir) && !["Users", "home", "tmp"].includes(dir) ? dir : "");
  return [...stages].slice(0, 3).join(" → ") + (scope ? ` · ${scope}` : "");
}
function describe(name, args) {
  const a = args ?? {};
  if (name === "terminal") return terminalStage(a.command, a.workdir);
  if (name === "execute_code") {
    const code = clip(a.code);
    const literal = /^\s*(?:\w+\s*=\s*)?(?:print\()?terminal\((['"])([^'"\n]+)\1/m.exec(code);
    if (literal) return terminalStage(literal[2]);
    if (/^\s*(?:print\()?(?:read_file|search_files)\(/m.test(code)) return "Inspecting project";
  }
  if (name === "search_files") return "Searching project";
  if (name === "delegate_task") return "Delegated work";
  if (name === "todo_list") return "Updating plan";
  if (!["patch", "write_file", "read_file"].includes(name)) return "";
  const diff = clip(a.patch);
  const files = [...diff.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)];
  const file = fileLabel(a.path || (files.length === 1 ? files[0][1] : ""));
  const fn =
    name === "patch"
      ? symbol(a.new_string || diff || a.old_string)
      : name === "write_file"
        ? symbol(a.content)
        : "";
  const action =
    name === "read_file" ? "Reading code" : name === "patch" ? "Editing" : "Writing file";
  return file ? `${action} · ${file}${fn ? ` → ${fn}` : ""}` : "";
}

export function createActivityStore() {
  const sessions = new Map(),
    listeners = new Set();
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getSnapshot(profile, id, source) {
      return sessions.get(key(profile, id, source)) ?? empty;
    },
    handleEvent(e, origin) {
      if (!events.has(e.type) || e.replayed || !e.session_id) return;
      // An unlabelled remote event cannot safely inherit the primary profile.
      if (!e.profile && e.connectionId && e.connectionId !== origin.connectionId) return;
      const profile = e.profile ?? origin.profile;
      if (!profile) return;
      const k = key(profile, e.session_id, e.connectionId ?? origin.connectionId);
      const epoch = e.replay_epoch ?? e.replayEpoch;
      let prev = sessions.get(k);
      if (epoch && prev?.epoch && epoch !== prev.epoch) prev = undefined;
      if (e.seq != null && e.seq <= prev?.seq) return;
      const reset = e.type === "message.start";
      if (!reset && prev?.admission && e.admission_id && prev.admission !== e.admission_id) return;
      let calls = reset ? [] : (prev?.turn.calls ?? []);
      let truncated = !reset && !!prev?.turn.truncated;
      let status = "running";
      if (e.type.startsWith("tool.")) {
        const p = e.payload,
          id = p?.tool_id;
        if (!id || typeof id !== "string" || id.length > 512 || prev?.turn.status === "ended")
          return;
        const i = calls.findIndex((c) => c.id === id);
        const start = e.type === "tool.start";
        if (i >= 0 && (start || calls[i].status !== "running")) return;
        const name =
          calls[i]?.name ??
          (typeof p.name === "string" && /^[\w.:-]{1,80}$/.test(p.name) ? p.name : "tool");
        const r = p.result;
        const failed =
          r?.success === false ||
          r?.ok === false ||
          r?.is_error === true ||
          !!r?.error ||
          (Number.isInteger(r?.exit_code) && r.exit_code !== 0);
        const stage = calls[i]?.stage || describe(name, p.args);
        const call = { id, name, stage, status: start ? "running" : failed ? "error" : "done" };
        if (!start && Number.isFinite(p.duration_s) && p.duration_s >= 0)
          call.durationS = p.duration_s;
        calls = calls.slice();
        if (i >= 0) calls[i] = call;
        else calls.push(call);
        if (calls.length > MAX_CALLS) {
          const evict = calls.findIndex((c) => c.status !== "running");
          calls.splice(evict >= 0 ? evict : 0, 1);
          truncated = true;
        }
      } else if (!reset) {
        calls = calls.map(unknown);
        status = e.type === "session.replay_gap" ? "gap" : "ended";
      }
      const summary = { running: 0, errors: 0, unknown: 0 };
      for (const c of calls) {
        if (c.status === "running") summary.running++;
        if (c.status === "error") summary.errors++;
        if (c.status === "unknown") summary.unknown++;
      }
      sessions.delete(k);
      sessions.set(k, {
        epoch: epoch ?? prev?.epoch,
        seq: e.seq ?? prev?.seq,
        admission: reset ? e.admission_id : (prev?.admission ?? e.admission_id),
        turn: { calls, truncated, summary, status },
      });
      if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
      for (const notify of listeners) notify();
    },
  };
}

const labels = new Map(
  Object.entries({
    read_file: "Reading file",
    search_files: "Search",
    terminal: "Terminal",
    patch: "Editing",
    write_file: "Writing file",
    delegate_task: "Delegation",
    execute_code: "Running code",
  }),
);
const states = {
  running: "◉ running",
  done: "✓ completed",
  error: "! error",
  unknown: "· no result",
};
const row = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "5px 10px",
  flexWrap: "wrap",
};
export function renderPanel({ turn }, open, setOpen) {
  const { calls, summary, truncated, status } = turn;
  const groups = [];
  if (open)
    for (const c of calls) {
      const last = groups.at(-1);
      if (last?.name === c.name && last.stage === c.stage) last.items.push(c);
      else groups.push({ name: c.name, stage: c.stage, items: [c] });
    }
  const active = [
    ...new Set(
      calls
        .filter((c) => c.status === "running")
        .map((c) => c.stage || labels.get(c.name) || c.name),
    ),
  ];
  const last = calls.at(-1);
  const headline = active.length
    ? `Now: ${active.slice(0, 3).join("  •  ")}${active.length > 3 ? ` +${active.length - 3}` : ""}`
    : last?.stage
      ? `Last stage: ${last.stage}`
      : "";
  const count = calls.length
    ? `${truncated ? "Showing " : ""}${calls.length} · running ${summary.running} · errors ${summary.errors}${summary.unknown ? ` · unknown ${summary.unknown}` : ""}`
    : "No calls";
  const note = status === "gap" ? " · event gap" : "";
  const title = [headline, "Tool activity", count + note].filter(Boolean).join(" · ");
  return jsx(Popover, {
    open,
    onOpenChange: setOpen,
    children: [
      jsx(
        PopoverTrigger,
        {
          type: "button",
          "aria-expanded": open,
          title,
          "aria-label": title,
          style: {
            display: "block",
            maxWidth: "min(30vw, 320px)",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            overflow: "hidden",
            background: "transparent",
            color: active.length ? "var(--ui-accent)" : "inherit",
            cursor: "pointer",
            font: "inherit",
            border: 0,
          },
          children: [
            open ? "▾ " : "▸ ",
            headline || "Tool activity",
            jsx(
              "span",
              {
                style: {
                  position: "absolute",
                  width: 1,
                  height: 1,
                  overflow: "hidden",
                  clipPath: "inset(50%)",
                },
                children: count + note,
              },
              "summary",
            ),
          ],
        },
        "toggle",
      ),
      open &&
        jsx(
          PopoverContent,
          {
            side: "top",
            align: "start",
            style: { width: "min(440px, 92vw)", padding: 8 },
            children: jsx("section", {
              style: { maxHeight: "min(35vh, 300px)", overflow: "auto", fontSize: 12 },
              children: [
                jsx("div", { style: row, children: title }, "heading"),
                ...groups.reverse().map(({ name, stage, items }) =>
                  jsx(
                    "div",
                    {
                      style: { ...row, borderTop: "1px solid var(--ui-stroke-secondary)" },
                      children: [
                        jsx(
                          "span",
                          {
                            style: { marginRight: "auto", overflowWrap: "anywhere" },
                            children:
                              (stage
                                ? `${stage} · ${labels.get(name) ?? name}`
                                : (labels.get(name) ?? name)) +
                              (items.length > 1 ? ` ×${items.length}` : ""),
                          },
                          "name",
                        ),
                        ...Object.entries(states).map(([state, label]) => {
                          const n = items.filter((c) => c.status === state).length;
                          return n
                            ? jsx(
                                "span",
                                {
                                  style: {
                                    color: state === "running" ? "var(--ui-accent)" : "inherit",
                                  },
                                  children: n > 1 ? `${label} ×${n}` : label,
                                },
                                state,
                              )
                            : null;
                        }),
                        items.length === 1 && items[0].durationS != null
                          ? `${items[0].durationS.toFixed(1)} s`
                          : null,
                      ],
                    },
                    items[0].id,
                  ),
                ),
              ],
            }),
          },
          "details",
        ),
    ],
  });
}

function Panel({ store }) {
  const [open, setOpen] = useState(false);
  const s = host.state;
  const id = useValue(s.focusedSessionId),
    profile = useValue(s.focusedSessionProfile);
  const owner = useValue(s.focusedSessionOwner ?? s.focusedSessionProfile);
  const source = useValue(s.connectionId ?? s.profile);
  const snap = useSyncExternalStore(store.subscribe, () =>
    store.getSnapshot(profile, id, owner?.connectionId ?? (s.connectionId ? source : null)),
  );
  return renderPanel(snap, open, setOpen);
}

export default {
  id: "orbit-activity",
  name: "Orbit · Activity",
  defaultEnabled: false,
  register(ctx) {
    const store = createActivityStore();
    const stop = ctx.onEvent("*", (e) => {
      if (!events.has(e.type)) return;
      store.handleEvent(e, {
        profile: host.state.profile.get(),
        connectionId: host.state.connectionId?.get(),
      });
    });
    ctx.onDispose(stop);
    ctx.register({ id: "activity", area: "statusBar.left", render: () => jsx(Panel, { store }) });
  },
};
