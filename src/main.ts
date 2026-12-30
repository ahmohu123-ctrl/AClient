// AClient - the launcher's screens.
//
// Home follows his drawing (37726-*.jpg): the main column is full-bleed artwork
// with the wordmark top-left, the account chip top-right, the instance block
// centred and three 144px cards along the bottom. The other screens keep the same
// shell - sidebar, main column, right panel - and the same measured geometry.
//
// Everything on screen comes from a real source: versions from Mojang's own
// manifest, mods and icons from Modrinth, server status from a real ping. Where
// there is no real content there is an honest empty state.

import stageArt from "./art/stage-default.svg?url";
import worldArt from "./art/hero.svg?url";
import { interactive, rovingGroup } from "./interaction";
import { note, watchFrames } from "./perf";
import { screenChange } from "./vfx";
import { api, inTauri, type DownloadRow, type Instance } from "./api";
import { getCurrentWindow } from "@tauri-apps/api/window";

type McVersion = { id: string; type: string; releaseTime: string };
type ModHit = {
  project_id: string; slug?: string; title: string; author: string; downloads: number;
  icon_url: string; description: string; categories?: string[];
};
type ServerStatus = {
  host: string; online: boolean; players?: number; max?: number;
  version?: string; motd?: string; latency?: number; icon?: string;
};

type Screen = "Home" | "Versions" | "Mods" | "Servers" | "Downloads" | "Settings" | "Profile";

const state = {
  versions: [] as McVersion[],
  releases: [] as McVersion[],
  mods: [] as ModHit[],
  servers: [] as ServerStatus[],
  selectedVersion: "",
  // The loader the player picked in the version pill. Fabric is the one this build
  // has proved end to end, so it is the default the pill starts on.
  loader: "fabric",
  // Real instances, once the UI can create them through the Rust side. Empty until
  // then, and the screens say so instead of showing a placeholder row.
  instances: [] as Instance[],
  // Java runtimes the Rust side found on this machine, with their real paths.
  java: [] as { path: string; major: number; vendor: string }[],
  // Everything on the Settings screen, as the launcher stores it. The launch path
  // reads the same rows, so the screen and the game never disagree.
  settings: (() => {
    try { return JSON.parse(localStorage.getItem("aclient.settings") || "{}") as Record<string, string>; }
    catch { return {} as Record<string, string>; }
  })(),
  // What the Rust side found on this machine: the newest crash report and the world
  // backups that exist. Null and empty until it answers, and the screens hide then.
  crash: null as import("./api").CrashReport | null,
  backups: [] as import("./api").Backup[],
  screen: "Home" as Screen,
  // A newer AClient release, when the check is on and one exists. Null otherwise.
  update: null as { version: string; url: string } | null,
  // Playtime and the last launches, read from the launcher's own launch records.
  playtime: { seconds: 0, sessions: 0, longest: 0 },
  recent: [] as import("./api").LaunchSession[],
  account: { name: "Player", kind: "offline" as "offline" | "microsoft" },
  // The game the launcher started, so PLAY can read RUNNING while it is up.
  gamePid: null as number | null,
  // What focus mode found running, read fresh when the prompt opens.
  backgroundApps: null as { pid: number; name: string; memory_mb: number }[] | null,
  // The hero artwork. This is AClient's own drawing, bundled with the app so the
  // packaged build never opens on a flat gradient. When the player has screenshots
  // of their own, the newest one takes its place. See docs/SPEC.md.
  screenshot: stageArt as string | null,
  // The player's own skin texture, as a data URL. Read from a PNG the player
  // picks, so the figure on the pedestal is their real skin and never stock art.
  skin: (localStorage.getItem("aclient.skin")
    // Dev preview only, like the stage photograph: ?skin shows the figure with a
    // sample texture so the slicing can be checked. The shipped build reads the
    // player's own PNG.
    ?? (import.meta.env.DEV && location.search.includes("skin") ? "/dev/test-skin.png" : null)) as string | null,
};

const fmt = new Intl.NumberFormat("en-US");
// mcsrvstat's "clean" MOTD still carries HTML entities ("&amp;", "&#x2764;").
const decodeEntities = (text: string) => {
  const area = document.createElement("textarea");
  area.innerHTML = text;
  return area.value;
};

const compact = (n: number) => n >= 1_000_000 ? (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M"
  : n >= 1_000 ? (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K" : fmt.format(n);

// Cards never cut a word: a summary is trimmed at a word boundary and gets an
// ellipsis only when something was actually removed. Used by every card component,
// so every screen inherits it.
function summarise(text: string, maxChars = 96): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const boundary = cut.lastIndexOf(" ");
  const trimmed = (boundary > maxChars * 0.6 ? cut.slice(0, boundary) : cut)
    .replace(/[\s,;:.\-–—]+$/, "");
  return `${trimmed}…`;
}

const el = (tag: string, cls?: string, text?: string) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

// Data sources. In dev the Vite middleware serves the same shapes under /api/*;
// in the packaged app those routes do not exist, so the front end talks to the
// upstream APIs directly. Both paths return real data from Mojang and Modrinth.
const MOJANG_MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

async function getJSON(primary: string, fallback: string) {
  const first = await fetch(primary).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (first) return first;
  return fetch(fallback, { headers: { "user-agent": "AClient/0.1 (launcher)" } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

/// Modrinth answers the launcher directly; this is the one place the app asks it
/// anything, so a filter chip and the first load cannot drift apart.
async function modrinth(url: string) {
  return fetch(url, { headers: { "user-agent": "AClient/0.1 (launcher)" } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

/// What each filter chip really asks Modrinth for. The chips are his design; the
/// queries behind them are Modrinth's own categories and search, so a chip that says
/// Performance shows optimisation mods and a chip that says HUD shows HUD mods.
const MOD_FILTERS: Record<string, string> = {
  "All Mods": `https://api.modrinth.com/v2/search?limit=24&index=downloads&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"]]))}`,
  Performance: `https://api.modrinth.com/v2/search?limit=24&index=downloads&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"], ["categories:optimization"]]))}`,
  PvP: `https://api.modrinth.com/v2/search?limit=24&index=downloads&query=pvp&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"]]))}`,
  HUD: `https://api.modrinth.com/v2/search?limit=24&index=downloads&query=hud&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"]]))}`,
  Visuals: `https://api.modrinth.com/v2/search?limit=24&index=downloads&query=visuals&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"]]))}`,
};

async function load() {
  // Only what the first screen needs is waited for. The Java scan alone measured 5.4
  // seconds on the packaged app, and the first screen was waiting for it before drawing
  // anything: that is the launcher feeling heavy before a single press. Everything slow
  // is asked for after the window is up, and whatever lands is drawn when it lands.
  const [rust, instances, stored] = await Promise.all([api.versions(), api.instances(), api.settings()]);
  if (stored) state.settings = { ...state.settings, ...stored };
  if (instances) state.instances = instances;
  if (rust?.versions) applyVersions(rust.versions);
  void loadTheRest(rust);
}

function applyVersions(versions: McVersion[]) {
  state.versions = versions;
  const wanted = state.settings.show_snapshots === "1"
    ? (v: McVersion) => v.type === "release" || v.type === "snapshot"
    : (v: McVersion) => v.type === "release";
  state.releases = versions.filter(wanted).slice(0, 12);
  state.selectedVersion = state.releases[0]?.id ?? "";
}

async function loadTheRest(rust: { versions: McVersion[] } | null) {
  const repaint = () => {
    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    if (!typing && state.screen === "Home") render();
  };

  // The slow reads, none of them in the way of the first frame.
  void (async () => {
    const [java, crash, backups] = await Promise.all([
      api.java().catch(() => null),
      state.instances[0] ? api.crashLatest(state.instances[0].id).catch(() => null) : Promise.resolve(null),
      state.instances[0] ? api.backups(state.instances[0].id).catch(() => []) : Promise.resolve([]),
    ]);
    if (java) state.java = java;
    state.crash = crash;
    state.backups = backups ?? [];
  })();

  const versionsRes = rust ?? (await getJSON("/api/mojang/versions", MOJANG_MANIFEST));
  if (!rust?.versions && versionsRes?.versions) applyVersions(versionsRes.versions);

  const modsRes = await modrinth(MOD_FILTERS["All Mods"]);
  if (modsRes?.hits) {
    state.mods = modsRes.hits;
    repaint();
  }

  // "Automatic client updates" means the launcher asks GitHub for its own newest
  // release on start; when the switch is off, nothing is asked.
  if (inTauri()) {
    const [stats, recent] = await Promise.all([
      api.playtime().catch(() => null),
      api.recentLaunches(4).catch(() => null),
    ]);
    if (stats) state.playtime = stats;
    if (recent) state.recent = recent;
    repaint();
  }

  if (inTauri() && state.settings.auto_update === "1") {
    void api.updateCheck().then((release) => {
      state.update = release ?? null;
      if (release) repaint();
    }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------- chrome

function logoMark(): HTMLElement {
  const mark = el("div", "mark");
  mark.innerHTML = `<svg viewBox="0 0 64 64" width="50" height="50" aria-label="AClient">
    <defs>
      <linearGradient id="top" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#6C82FF"/><stop offset="1" stop-color="#2B4BFF"/>
      </linearGradient>
      <linearGradient id="left" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4C66FF"/><stop offset="1" stop-color="#1E36C8"/>
      </linearGradient>
      <linearGradient id="right" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2B4BFF"/><stop offset="1" stop-color="#17279B"/>
      </linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="2.2" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <g filter="url(#glow)">
      <path d="M32 6 58 20 32 34 6 20z" fill="url(#top)"/>
      <path d="M6 20 32 34v24L6 44z" fill="url(#left)"/>
      <path d="M58 20 32 34v24l26-14z" fill="url(#right)"/>
      <path d="M32 20 45 27 32 34 19 27z" fill="#0d1218" opacity=".55"/>
    </g>
  </svg>`;
  return mark;
}

const NAV: [Screen, string][] = [
  ["Home", "M4 11.2 12 4.5l8 6.7V20a1 1 0 0 1-1 1h-4.6v-5.6H9.6V21H5a1 1 0 0 1-1-1z"],
  // His Versions Manager's own mark (37718): a stack of three plates.
  ["Versions", "M12 3.2 21.4 8.6 12 14 2.6 8.6zM4.4 12.1l7.6 4.4 7.6-4.4 1.8 1-9.4 5.4-9.4-5.4zM4.4 16l7.6 4.4 7.6-4.4 1.8 1-9.4 5.4-9.4-5.4z"],
  ["Mods", "M9.5 3.5a2 2 0 0 1 4 0V5H17a1 1 0 0 1 1 1v3.2h1.4a2 2 0 0 1 0 4H18V18a1 1 0 0 1-1 1h-3.4v1.4a2 2 0 0 1-4 0V19H6a1 1 0 0 1-1-1v-3.6H3.6a2 2 0 0 1 0-4H5V6a1 1 0 0 1 1-1h3.5z"],
  ["Servers", "M3.5 5.5h17a1 1 0 0 1 1 1v4h-19v-4a1 1 0 0 1 1-1zm0 8h17a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z"],
  // Downloads: an arrow coming down into a tray, the mark his older window gave it.
  ["Downloads", "M12 3v9.2l3.1-3.1 1.4 1.4-5.5 5.5-5.5-5.5 1.4-1.4L10 12.2V3zM4 16.5h16V21H4zm2 2.2v.5h12v-.5z"],
  ["Settings", "M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM10.2 3.5h3.6l.5 2.2c.6.2 1.1.5 1.6.9l2.1-.8 1.8 3.1-1.7 1.5c.1.5.1 1.1 0 1.6l1.7 1.5-1.8 3.1-2.1-.8c-.5.4-1 .7-1.6.9l-.5 2.2h-3.6l-.5-2.2c-.6-.2-1.1-.5-1.6-.9l-2.1.8-1.8-3.1 1.7-1.5a5.6 5.6 0 0 1 0-1.6L3.2 8.9l1.8-3.1 2.1.8c.5-.4 1-.7 1.6-.9z"],
  ["Profile", "M12 12.4a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4.4 20.6c.6-3.6 3.8-5.6 7.6-5.6s7 2 7.6 5.6z"],
];

function sidebar(): HTMLElement {
  const nav = el("nav", "sidebar");
  // His window puts the mark and the wordmark on one line at the top of the sidebar,
  // the wordmark running a little past the column's edge. The logo is the same element
  // it always was; only its place is his.
  const brand = el("div", "brand-row");
  brand.append(logoMark(), el("span", "brand", "AClient"));
  nav.appendChild(brand);

  const list = el("div", "nav-list");
  NAV.forEach(([label, path]) => {
    const item = el("div", "nav-item" + (label === state.screen ? " active" : ""));
    item.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
    item.appendChild(el("span", "nav-label", label));
    interactive(item, {
      kind: "nav",
      label,
      onActivate: () => {
        if (state.screen === label) return;
        state.screen = label;
        location.hash = label === "Home" ? "" : label;
        render();
      },
    });
    list.appendChild(item);
  });
  nav.appendChild(list);
  rovingGroup(list, ".nav-item");
  return nav;
}

// A soft fade at the bottom of a scrolling region, so a card cut by the fold reads
// as "more below" rather than as a card that is clipped. It never eats a click.
function foldFade(sticky: boolean): HTMLElement {
  return el("div", sticky ? "fold fold-sticky" : "fold");
}

function accountChip(): HTMLElement {
  const chip = el("div", "account");
  const head = el("div", "account-head");
  const meta = el("div", "account-meta");
  meta.append(el("div", "account-name", state.account.name),
    el("div", "account-state", state.account.kind === "microsoft" ? "Microsoft account" : "Offline account"));
  chip.append(head, meta);
  interactive(chip, { kind: "chip", label: "Account" });
  return chip;
}

// ---------------------------------------------------------------- home

// The instance the screens act on: the one for the version and loader the pill shows.
// Reading a list never creates anything - a screen that is only showing the folder must
// not leave a new instance behind, and creating one is a database write plus a folder on
// disk, which is exactly the sort of work that makes a click feel slow.
function currentInstance(): Instance | null {
  return state.instances.find(
    (i) => i.version === state.selectedVersion && i.loader.toLowerCase() === state.loader) ?? null;
}

// The same instance, created the first time something really needs it: Play, or a
// button the player pressed that has to put a jar somewhere.
async function ensureInstance(): Promise<Instance | null> {
  if (!inTauri()) return null;
  const existing = state.instances.find(
    (i) => i.version === state.selectedVersion && i.loader.toLowerCase() === state.loader);
  if (existing) return existing;
  const id = await api.createInstance(
    `${loaderName()} ${state.selectedVersion}`, state.selectedVersion, state.loader);
  state.instances = (await api.instances()) ?? state.instances;
  return state.instances.find((i) => i.id === id) ?? null;
}

/// What just happened on the Mods screen, in the line under its title, so the answer
/// to a press is visible where the press was.
function setModsNote(text: string) {
  const note = document.querySelector(".page-mods .page-sub");
  if (note) note.textContent = text;
}

function loaderName(): string {
  return state.loader === "neoforge" ? "NeoForge" : state.loader === "forge" ? "Forge" : "Fabric";
}

// Focus mode's one screen: what else is running and eating memory, and the choice of
// what to close before the game starts. It resolves with the pids to close, an empty
// list to go ahead as things are, or null when the player backs out.
async function focusPrompt(): Promise<number[] | null> {
  // Read at the moment the prompt opens, not at boot: the point of the screen is what
  // is running now.
  state.backgroundApps = (await api.backgroundApps().catch(() => null)) ?? [];
  return new Promise((resolve) => {
    const apps = state.backgroundApps ?? [];
    if (apps.length === 0) {
      resolve([]);
      return;
    }
    const picked = new Set<number>();
    const overlay = el("div", "focus-overlay");
    const panel = el("div", "focus-panel");

    const head = el("div", "focus-head");
    head.append(
      el("h2", "focus-title", "Before the game starts"),
      el("p", "focus-sub", `${apps.length} apps are using memory. Close what you do not need, and the game starts with the room it wants.`),
    );

    const list = el("div", "focus-list");
    apps.forEach((app) => {
      const row = el("label", "focus-row");
      const box = el("input", "focus-check") as HTMLInputElement;
      box.type = "checkbox";
      box.addEventListener("change", () => {
        if (box.checked) picked.add(app.pid);
        else picked.delete(app.pid);
        total.textContent = `${picked.size} selected`;
      });
      const name = el("span", "focus-app", app.name);
      const memory = el("span", "focus-mem", `${app.memory_mb} MB`);
      row.append(box, name, memory);
      list.append(row);
    });

    const total = el("div", "focus-total", "0 selected");
    const footer = el("div", "focus-actions");

    const closeAll = el("button", "focus-primary", "Close all and play");
    interactive(closeAll, {
      kind: "primary",
      label: "Close every listed app, then play",
      onActivate: () => {
        overlay.remove();
        resolve(apps.map((app) => app.pid));
      },
    });

    const closePicked = el("button", "focus-secondary", "Close selected and play");
    interactive(closePicked, {
      kind: "secondary",
      label: "Close the selected apps, then play",
      onActivate: () => {
        overlay.remove();
        resolve([...picked]);
      },
    });

    const leave = el("button", "focus-ghost", "Play without closing anything");
    interactive(leave, {
      kind: "secondary",
      label: "Play without closing anything",
      onActivate: () => {
        overlay.remove();
        resolve([]);
      },
    });

    const cancel = el("button", "focus-ghost", "Cancel");
    interactive(cancel, {
      kind: "secondary",
      label: "Cancel the launch",
      onActivate: () => {
        overlay.remove();
        resolve(null);
      },
    });

    footer.append(closeAll, closePicked, leave, cancel);
    panel.append(head, list, total, footer);
    overlay.append(panel);
    document.body.append(overlay);
  });
}

// PLAY reads RUNNING while the game is up. The game is another process, so the launcher
// asks whether it is still there and puts PLAY back when it is not.
let watchingGame = false;
function watchGame(): void {
  if (watchingGame) return;
  watchingGame = true;
  const tick = window.setInterval(() => {
    const pid = state.gamePid;
    if (pid === null || !inTauri()) {
      window.clearInterval(tick);
      watchingGame = false;
      return;
    }
    void api.alive(pid).then((alive) => {
      if (alive === false) {
        window.clearInterval(tick);
        watchingGame = false;
        state.gamePid = null;
        if (state.screen === "Home") render();
      }
    });
  }, 4000);
}

function homeStage(): HTMLElement {
  const wrap = el("div", "stage-center");
  const title = el("h1", "stage-title");
  const controls = el("div", "stage-controls");

  const play = el("button", "play", "PLAY");
  interactive(play, {
    kind: "primary",
    label: "Play",
    onActivate: () => { void startGame(); },
  });

  // The way into the library from the front screen. It sits beside Play, so a player
  // who lands here can reach the mods in one press without hunting the sidebar.
  const library = el("button", "stage-library", "MOD LIBRARY");
  interactive(library, {
    kind: "secondary",
    label: "Open the mod library",
    onActivate: () => {
      state.screen = "Mods";
      location.hash = "Mods";
      render();
    },
  });

  // Focus mode: before the game starts, the launcher shows what else is holding memory
  // and lets the player close it. The switch decides whether that step happens; it is
  // remembered, so it happens on the next launch too.
  const focusButton = el("button", "stage-focus",
    state.settings.focus_mode === "1" ? "FOCUS MODE \u00b7 ON" : "FOCUS MODE");
  interactive(focusButton, {
    kind: "secondary",
    label: "Focus mode: see what is running before the game starts",
    onActivate: () => {
      const on = state.settings.focus_mode === "1";
      const next = on ? "0" : "1";
      state.settings.focus_mode = next;
      focusButton.textContent = on ? "FOCUS MODE" : "FOCUS MODE \u00b7 ON";
      if (inTauri()) void api.setSetting("focus_mode", next);
    },
  });

  const pill = el("div", "version-pill");
  const picker = el("select", "version-select") as HTMLSelectElement;
  state.releases.forEach((v) => {
    const option = el("option") as HTMLOptionElement;
    option.value = v.id;
    option.textContent = v.id;
    option.selected = v.id === state.selectedVersion;
    picker.appendChild(option);
  });
  // The loader is a real choice, not a label: the same pill his mockup draws, with
  // the word after the dot made selectable.
  // His pill reads "1.21.4 - Fabric" with a chevron at the right edge, so the version,
  // the dash and the loader sit together and the chevron takes the end.
  const separator = el("span", "pill-sep", "-");
  const loaderPicker = el("select", "loader-select") as HTMLSelectElement;
  [["fabric", "Fabric"], ["neoforge", "NeoForge"], ["forge", "Forge"]].forEach(([value, label]) => {
    const option = el("option") as HTMLOptionElement;
    option.value = value;
    option.textContent = label;
    option.selected = value === state.loader;
    loaderPicker.appendChild(option);
  });
  loaderPicker.addEventListener("change", () => {
    state.loader = loaderPicker.value;
    refresh();
  });
  const chevron = el("span", "pill-chevron");
  chevron.innerHTML = `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" stroke-width="1.4"
      stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  pill.append(picker, separator, loaderPicker, chevron);
  interactive(pill, { kind: "chip", label: "Minecraft version and loader" });

  // The bar under PLAY: while the game is being prepared it says what is being fetched,
  // and once it is up it holds the last real number the launch reported.
  const barBlock = el("div", "play-progress");
  const barLabel = el("div", "play-progress-label", "");
  const bar = el("div", "play-bar");
  const barFill = el("div", "play-bar-fill");
  bar.append(barFill);
  barBlock.append(barLabel, bar);

  const status = el("div", "stage-status");
  const refresh = () => {
    // The instance name once, then the version: "AClient · 26.4.1", never
    // "AClient Client · Update ..." twice over.
    title.textContent = `${state.account.name === "Player" ? "AClient" : state.account.name} · UPDATE ${state.selectedVersion}`;
    status.innerHTML = `<i class="dot"></i> ${loaderName()} ${state.selectedVersion} <span class="sep">•</span> Ready to play <i class="dot"></i>`;
  };
  picker.addEventListener("change", () => {
    state.selectedVersion = picker.value;
    refresh();
  });
  refresh();

  // PLAY does the real thing: find or create the instance for this version, then
  // hand it to the Rust side to resolve, download, find Java and start the game.
  // Outside the packaged app there is no Rust process, and the status line says so
  // instead of pretending a launch happened.
  // Real progress from the engine: every stage of the launch reports where it is, so the
  // bar shows what is being fetched and how far along it is.
  const progressLine = (payload: { stage?: string; done?: number; total?: number; label?: string }) => {
    if (!payload || typeof payload.done !== "number" || typeof payload.total !== "number") return;
    const share = payload.total > 0 ? payload.done / payload.total : 0;
    // Java is one step of the whole launch, assets are the long one: the bar keeps its
    // weight by giving Java the first fifth and the assets the rest.
    const percent = payload.stage === "java" ? 5 + share * 15 : 20 + share * 80;
    barFill.style.width = `${Math.max(4, Math.min(100, percent)).toFixed(1)}%`;
    if (payload.label) barLabel.textContent = payload.label;
  };
  void (async () => {
    try {
      const { listen } = await import("@tauri-apps/api/event");
      await listen<{ stage: string; done: number; total: number; label: string }>(
        "launch-progress", (event) => progressLine(event.payload));
    } catch {
      // Outside the packaged app there is no event bridge; the bar keeps its stage text.
    }
  })();

  async function startGame() {
    if (!inTauri()) {
      status.innerHTML = `<i class="dot warn"></i> The Rust side is not running in this window, so PLAY cannot start the game from here.`;
      return;
    }
    play.textContent = "PREPARING";
    play.classList.add("busy");
    play.classList.add("preparing");
    bar.classList.add("active");
    bar.classList.remove("done");
    barFill.style.width = "8%";
    barLabel.textContent = "Checking Java and the version files…";
    try {
      let instance = state.instances.find(
        (i) => i.version === state.selectedVersion && i.loader.toLowerCase() === state.loader);
      if (!instance) {
        status.innerHTML = `<i class="dot"></i> Creating ${loaderName()} ${state.selectedVersion}…`;
        const id = await api.createInstance(
          `${loaderName()} ${state.selectedVersion}`, state.selectedVersion, state.loader);
        state.instances = (await api.instances()) ?? state.instances;
        instance = state.instances.find((i) => i.id === id);
      }
      if (!instance) throw new Error("AClient created the instance but could not read it back.");
      // Focus mode asks first: what is running, and what should make room. A cancel
      // here means the player changed their mind, so the launch does not happen.
      if (state.settings.focus_mode === "1") {
        play.textContent = "PLAY";
        play.classList.remove("busy");
        const picked = await focusPrompt();
        if (picked === null) {
          status.innerHTML = `<i class="dot"></i> Launch cancelled`;
          return;
        }
        if (picked.length > 0) {
          status.innerHTML = `<i class="dot"></i> Closing ${picked.length} app${picked.length === 1 ? "" : "s"}…`;
          const results = await api.closeApps(picked).catch(() => []);
          const closed = results.filter((r) => r.closed).length;
          const refused = results.filter((r) => !r.closed);
          if (refused.length > 0) {
            status.innerHTML = `<i class="dot warn"></i> Closed ${closed} · ${refused.length} refused by Windows`;
          }
        }
        play.textContent = "PREPARING";
        play.classList.add("busy", "preparing");
        barLabel.textContent = "Waiting for your choice…";
      }
      // What the launcher really knows before the launch: whether this instance has a
      // Java it can start with, or whether one has to come down first.
      const java = await api.instanceJava(instance.id).catch(() => null);
      if (java) {
        barFill.style.width = "18%";
        barLabel.textContent = java.found
          ? `Java ${java.major ?? ""} found · preparing ${instance.version}`
          : `Java ${java.required ?? ""} is not on this machine · fetching it first`;
      }
      status.innerHTML = `<i class="dot"></i> Launching ${loaderName()} ${instance.version}…`;
      const result = await api.launch(instance.id);
      const javaName = result.java.split("/").pop() ?? result.java;
      status.innerHTML = `<i class="dot"></i> Running · ${javaName} · ${result.assets_downloaded} assets checked`;
      // RUNNING stays until the game process ends, then PLAY comes back by itself.
      play.textContent = "RUNNING";
      play.classList.remove("busy", "preparing");
      play.classList.add("running");
      bar.classList.add("done");
      bar.classList.remove("active");
      barFill.style.width = "100%";
      barLabel.textContent = `Running · ${result.assets_downloaded} assets checked`;
      state.gamePid = result.pid;
      watchGame();
    } catch (error) {
      play.textContent = "PLAY";
      play.classList.remove("busy", "preparing");
      bar.classList.remove("active");
      barFill.style.width = "0%";
      barLabel.textContent = "";
      const message = error instanceof Error ? error.message : String(error);
      status.innerHTML = `<i class="dot warn"></i> ${message}`;
    }
  }

  controls.append(play, pill, library, focusButton);
  // The bar sits between the controls and the status line, so it reads as PLAY's own.
  wrap.append(title, controls, barBlock, status);

  // A crash is the one thing that should meet the player on Home, and the report
  // names the mod that did it, so the fix is one click and not a search.
  if (state.crash) {
    const strip = el("div", "crash-strip");
    const text = el("div", "crash-text");
    text.append(el("div", "crash-title", state.crash.summary),
      el("div", "crash-sub", state.crash.description || "AClient read the newest crash report."));
    strip.append(text);
    const guilty = state.crash.culprits[0];
    const jar = state.crash.culprit_files[0];
    const instance = state.instances[0];
    if (guilty && jar && instance) {
      const off = el("button", "button", `Turn off ${guilty}`);
      interactive(off, {
        kind: "secondary",
        label: `Turn off ${guilty}`,
        onActivate: () => {
          api
            .setModEnabled(instance.id, jar, false)
            .then((message) => {
              strip.classList.add("done");
              text.innerHTML = "";
              text.append(el("div", "crash-title", message),
                el("div", "crash-sub", "Launch again; the mod is still on disk if you want it back."));
            })
            .catch((error) => {
              text.append(el("div", "crash-sub", String(error instanceof Error ? error.message : error)));
            });
        },
      });
      strip.append(off);
    }
    wrap.append(strip);
  }
  return wrap;
}

function homeCards(): HTMLElement {
  const row = el("div", "cards");
  const release = state.releases.find((v) => v.id === state.selectedVersion);
  const news = state.mods[0];

  // His cards are pictures with the caption along the bottom edge, not text blocks:
  // the picture is the instance's own screenshot (the same artwork the stage uses),
  // and the caption sits on it over a scrim. The one line of real detail under the
  // caption is what the card is actually about.
  const card = (index: number, caption: string, detail: string, meta: string, open: () => void, icon?: string) => {
    const node = el("article", `card card-${index + 1}`);
    const text = el("div", "card-text");
    // A real icon when the card is about a real project: it fills the top of the
    // surface with something true instead of leaving the middle of the card empty.
    if (icon) {
      const art = el("img", "card-icon") as HTMLImageElement;
      art.src = icon;
      art.alt = "";
      art.loading = "lazy";
      text.append(art);
    }
    text.append(el("div", "card-caption", caption), el("div", "card-detail", detail), el("div", "card-meta", meta));
    node.append(text);
    node.title = `${caption} · ${meta}`;
    // A card is a control, so it goes somewhere: the news opens the project it is
    // about, the patch notes open the version it names, the server card opens Servers.
    interactive(node, { kind: "card", label: `${caption}. ${detail}`, onActivate: open });
    return node;
  };
  const openOutside = (url: string) => {
    if (inTauri()) void import("@tauri-apps/plugin-opener").then((mod) => mod.openUrl(url));
  };
  const goTo = (screen: Screen) => () => {
    state.screen = screen;
    location.hash = screen;
    render();
  };

  const releasedShort = release
    ? new Date(release.releaseTime).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";

  row.append(
    card(0, "Latest news",
      // The card is 144px tall, which is two lines of detail under a caption that can
      // itself take two: a longer summary was cut through the middle of its third line
      // by the card's own bottom edge. Forty-six characters ends on a word and fits.
      news ? (news.description || "").replace(/\s+/g, " ").trim() : "No Modrinth project loaded yet.",
      news ? `${news.title} · ${compact(news.downloads)} downloads` : "Modrinth",
      () => {
        if (news) openOutside(`https://modrinth.com/mod/${news.slug || news.project_id}`);
      }, news?.icon_url),
    card(1, `Patch notes ${state.selectedVersion}`,
      // The date alone fits beside the caption; the sentence it came from did not.
      release ? releasedShort : "Mojang's release manifest is not loaded yet.",
      `What this instance runs · ${loaderName()} ${state.selectedVersion}`,
      goTo("Versions")),
    // No third card: with no server checked there was nothing real to put in it, and a
    // card that only says "nothing yet" is a placeholder, not an empty state.
  );
  return row;
}

function home(): HTMLElement {
  const main = el("main", "main");
  // The bundled drawing is the hero's fallback, not a screenshot: when it is what is
  // set, the cards keep their own captures of the game's world instead of repeating it.
  // The live game frame when there is one, and the bundled world drawing when there is
  // not: the stage is artwork in his drawing, so a flat gradient is a missing screen,
  // not a quiet one. Mods already falls back this way; Home did not, and its stage went
  // flat in every build that had no screenshot to show.
  main.style.setProperty(
    "--stage-image",
    state.screenshot && state.screenshot !== stageArt ? `url(${state.screenshot})` : `url(${worldArt})`,
  );
  if (state.screenshot && state.screenshot !== stageArt) {
    main.style.setProperty("--card-image", `url(${state.screenshot})`);
  }
  main.append(homeStage(), homeCards());
  if (state.update) main.append(updateBar(state.update));
  return main;
}

/// The bar that only appears when AClient really has a newer release published.
function updateBar(release: { version: string; url: string }): HTMLElement {
  const bar = el("div", "update-bar");
  bar.append(el("span", "update-text", `AClient ${release.version} is available`));
  const open = el("button", "update-open", "Open release");
  interactive(open, {
    kind: "secondary",
    label: "Open the release page",
    onActivate: () => {
      if (inTauri()) void import("@tauri-apps/plugin-opener").then((mod) => mod.openUrl(release.url));
    },
  });
  bar.append(open);
  return bar;
}

// ----------------------------------------------------------------- mods
/// Modrinth's version_number arrives decorated for the game and loader it was built
/// for ("mc26.4.0-9.4-fabric"). The decoration comes off and what is left is the mod's
/// own version; if nothing numeric survives, the raw string stays.
function cleanVersion(raw: unknown): string {
  let text = String(raw ?? "").split("+")[0].trim();
  text = text.replace(/^mc[\d.]*[-_.]?/i, "");
  text = text.replace(/[-_.](fabric|forge|neoforge|quilt|liteloader)$/i, "");
  text = text.replace(/^v(?=\d)/i, "");
  const numeric = text.match(/\d+(?:\.\d+)*(?:[-_.][0-9A-Za-z.]+)?/);
  return numeric ? numeric[0] : text || "1.0";
}


function modCard(mod: ModHit): HTMLElement {
  const card = el("article", "mod-card");
  const icon = el("img", "mod-icon") as HTMLImageElement;
  icon.src = mod.icon_url;
  icon.alt = "";
  icon.loading = "lazy";

  const body = el("div", "mod-body");
  const chipLine = el("div", "mod-meta");
  // His chip line is the mod's own version and its category: "v0.5.8 • Performance".
  // The version is Modrinth's newest release for the project, fetched for this card;
  // until that answer is in, the chip shows the category alone rather than a guess.
  const loaders = new Set(["fabric", "forge", "neoforge", "quilt", "liteloader", "rift", "modloader"]);
  const category = (mod.categories ?? []).find((name) => !loaders.has(name));
  const versionChip = el("span", "mod-meta-version", "");
  chipLine.append(versionChip);
  const categoryChip = el("span", "mod-meta-cat", category ? category.replace(/^./, (c) => c.toUpperCase()) : "Mod");
  chipLine.append(categoryChip);
  void modrinth(`https://api.modrinth.com/v2/project/${mod.project_id}/version?limit=1`).then((versions) => {
    const newest = Array.isArray(versions) ? versions[0] : null;
    if (newest?.version_number) {
      // His line carries the mod's own version, nothing else: Modrinth's
      // version_number arrives decorated for the game and loader it was built for
      // ("mc26.4.0-9.4-fabric"), so that decoration comes off and what is left is
      // the version itself. If nothing numeric survives, the raw string stays.
      const own = cleanVersion(newest.version_number);
      versionChip.textContent = `v${own}`;
    }
  });
  body.append(el("div", "mod-title", mod.title), chipLine,
    el("div", "mod-desc", summarise(mod.description || "")));

  const controls = el("div", "mod-controls");
  const gear = el("button", "mod-gear", "⚙");
  interactive(gear, { kind: "secondary", label: `Settings for ${mod.title}` });
  // The switch is the install switch, and it does the real thing: the newest build of
  // this project that matches the instance's version and loader is downloaded into the
  // instance's mods folder by the Rust side. If there is no such build, it says so and
  // stays off rather than turning on a lie.
  const toggle = el("button", "mod-toggle", "");
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", "false");
  interactive(toggle, {
    kind: "toggle",
    label: `Install ${mod.title}`,
    onActivate: () => {
      void (async () => {
        if (toggle.classList.contains("on")) {
          toggle.classList.remove("on");
          toggle.setAttribute("aria-checked", "false");
          return;
        }
        const instance = await ensureInstance();
        if (!instance) {
          setModsNote(`The Rust side is not running in this window, so nothing can be installed from here.`);
          return;
        }
        toggle.classList.add("busy");
        try {
          const file = await api.installMod(instance.id, mod.project_id);
          toggle.classList.remove("busy");
          toggle.classList.add("on");
          toggle.setAttribute("aria-checked", "true");
          setModsNote(`${file} is in ${instance.name}'s mods folder.`);
        } catch (error) {
          toggle.classList.remove("busy");
          const message = error instanceof Error ? error.message : String(error);
          setModsNote(`${mod.title}: ${message}`);
        }
      })();
    },
  });
  controls.append(gear, toggle);

  card.append(icon, body, controls);
  interactive(card, { kind: "card", label: mod.title });
  return card;
}

/// The Installed chip carries the number of jars that are really in the folder, so the
/// count is read from the disk rather than guessed: "Installed (4)". It stays plain when
/// the folder cannot be read at all, because then there is no number to give.
let installedChip: HTMLElement | null = null;

function setInstalledCount(count: number | null) {
  if (!installedChip) return;
  const label = count === null ? "Installed" : `Installed (${count})`;
  installedChip.textContent = label;
  installedChip.setAttribute("aria-label", count === null ? "Installed mods" : `Installed mods, ${count} in this instance`);
}

/// The Installed view: the jars that are really in the instance's mods folder, each with
/// the switch that turns it off or back on. An empty folder says so rather than showing
/// anything invented.
async function showInstalled(grid: HTMLElement, footer: HTMLElement) {
  const empty = (title: string, note: string) => {
    const box = el("div", "panel-empty");
    box.append(el("strong", "", title), el("span", "", note));
    return box;
  };
  grid.innerHTML = "";
  footer.innerHTML = "";
  grid.classList.add("mod-grid-empty");
  const instance = currentInstance();
  if (!instance) {
    setInstalledCount(null);
    setModsNote("No launcher behind this window, so the mods folder cannot be read.");
    grid.append(empty("Installed mods", "The list comes from the instance's mods folder, which this window cannot read."));
    return;
  }
  const mods = (await api.installedMods(instance.id)) ?? [];
  setInstalledCount(mods.length);
  if (mods.length > 0) grid.classList.remove("mod-grid-empty");
  setModsNote(`What is really in ${instance.name}'s mods folder.`);
  if (mods.length === 0) {
    grid.append(empty("No mods in this instance yet",
      `Add one from the Browse Modrinth tab and its jar lands in ${instance.name}'s mods folder.`));
  }
  mods.forEach((mod) => {
    const card = el("article", "mod-card mod-card-file");
    const body = el("div", "mod-body");
    const chips = el("div", "mod-chips");
    chips.append(el("span", "mod-chip", mod.enabled ? "on" : "off"),
      el("span", "mod-chip", state.selectedVersion));
    body.append(el("div", "mod-title", mod.file), chips,
      el("div", "mod-desc", mod.enabled ? "Loaded when the game starts." : "Renamed to .disabled, so the game skips it."));
    const controls = el("div", "mod-controls");
    const toggle = el("button", "mod-toggle" + (mod.enabled ? " on" : ""), "");
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", mod.enabled ? "true" : "false");
    interactive(toggle, {
      kind: "toggle",
      label: `Turn ${mod.file} ${mod.enabled ? "off" : "on"}`,
      onActivate: () => {
        void (async () => {
          toggle.classList.add("busy");
          try {
            const said = await api.setModEnabled(instance.id, mod.file, !mod.enabled);
            setModsNote(said);
            await showInstalled(grid, footer);
          } catch (error) {
            toggle.classList.remove("busy");
            setModsNote(error instanceof Error ? error.message : String(error));
          }
        })();
      },
    });
    controls.append(toggle);
    card.append(body, controls);
    interactive(card, { kind: "card", label: mod.file });
    grid.append(card);
  });
  const on = mods.filter((m) => m.enabled).length;
  footer.append(el("span", "", `${mods.length} jar${mods.length === 1 ? "" : "s"} in ${instance.name}`),
    el("span", "sep", "•"), el("span", "", `${on} on, ${mods.length - on} off`),
    el("span", "sep", "•"), el("span", "", loaderName() + " " + state.selectedVersion));
}

// His grid ends on a whole card with the footer below it, never on a card cut in
// half. The rows are sized to divide the space that is actually there, so the last
// visible row is complete at any window size, and a list too short to fill the space
// keeps its natural height instead of stretching.
function fitRows(grid: HTMLElement, gap: number, minRow: number, card: string, stretch = false) {
  const box = grid.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(grid).paddingBottom) || 0;
  const height = box.height - pad;
  if (!height) return;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
  // A row is as tall as the card actually draws, not as tall as the minimum allowed:
  // a card whose version line wraps needs more than the minimum, and forcing the
  // minimum cut the bottom of the last row off at the fold.
  grid.style.gridAutoRows = "auto";
  const sample = grid.querySelector<HTMLElement>(card);
  const drawn = sample ? Math.ceil(sample.getBoundingClientRect().height) : 0;
  const rowHeight = Math.max(minRow, drawn);
  const fit = Math.max(1, Math.floor((height + gap) / (rowHeight + gap)));
  const items = grid.querySelectorAll(card).length;
  // A grid whose cards end halfway down the page leaves the rest of the panel empty.
  // On a screen whose list is short - the cosmetics wardrobe has ten pieces - the rows
  // take the spare height instead, up to a cap so a card never turns into a banner.
  const rows = stretch
    ? Math.min(fit, Math.max(1, Math.ceil(items / columns)))
    : fit;
  const target = stretch
    ? Math.min(rowHeight * 1.9, (height - (rows - 1) * gap) / rows)
    : items <= rows * columns
      ? rowHeight
      : (height - (rows - 1) * gap) / rows;
  // The row height is always written back: leaving the grid on "auto" after measuring
  // let the cards fall to their text-only height and the artwork spilled over the
  // titles. Writing a value that is already in place changes nothing, so the
  // observer below settles instead of looping.
  grid.style.gridAutoRows = `${Math.round(target)}px`;
}

/// The fit is only as good as the height it measured: a window that is maximised after
/// the screen was drawn, or a font that lands a moment later, leaves the grid sized for
/// the old box and the last row cut in half. So each grid is re-fitted whenever its own
/// box changes, which covers both without a timer.
function fitRowsOnResize(grid: HTMLElement, gap: number, minRow: number, card: string, stretch = false) {
  fitRows(grid, gap, minRow, card, stretch);
  const marked = grid as HTMLElement & { aclientObserved?: boolean };
  if (marked.aclientObserved) return;
  marked.aclientObserved = true;
  const observer = new ResizeObserver(() => fitRows(grid, gap, minRow, card, stretch));
  observer.observe(grid);
  // The cards grow after the first paint - a mod's version number arrives from
  // Modrinth a moment later and wraps the line - so the card itself is watched too.
  // Without it the row kept the height it had when the grid was still empty of text
  // and the bottom row was cut by the fold.
  const sample = grid.querySelector(card);
  if (sample) observer.observe(sample);
}

function mods(): HTMLElement {
  // His Mods Manager (37727): the artwork runs edge to edge behind everything, the
  // title and account chip sit on it, then the search row, the filter chips, and a
  // grid that fills the window - cards wide and short, no dead space at the sides or
  // the bottom.
  const main = el("main", "page page-fill page-mods");
  // Same treatment as Home: the live game frame when there is one, and the capture
  // from our own demo world behind the cards when there is not. Never flat black.
  main.style.setProperty(
    "--stage-image",
    // The artwork is imported, not written as a path: the bundler hashes the file into
    // assets/, so a literal "./art/world-1.jpg" is a 404 in the packaged app and the
    // stage fell back to a flat gradient while the dev preview looked right.
    state.screenshot && state.screenshot !== stageArt ? `url(${state.screenshot})` : `url(${worldArt})`,
  );

  const head = el("div", "page-head page-head-fill");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Mod library"),
    el("p", "page-sub", "The mods in this instance, and a profile saved from them"));
  head.append(titles);

  const toolbar = el("div", "toolbar");
  const search = el("input", "search") as HTMLInputElement;
  search.placeholder = "Search mods…";
  search.type = "search";
  const add = el("button", "add-mod", "+  Add Mod");
  interactive(add, { kind: "primary", label: "Add a mod" });
  toolbar.append(search, add);

  // The library is the front door: the jars that are really in this instance's folder,
  // which is the thing he can work from. Modrinth is the browse tab next to it.
  const chips = el("div", "chips");
  ["Installed", "Browse Modrinth", "Performance", "PvP", "HUD", "Visuals"].forEach((label, index) => {
    const chip = el("button", "filter-chip" + (index === 0 ? " active" : ""), label);
    if (label === "Installed") installedChip = chip;
    interactive(chip, {
      kind: "chip",
      label,
      onActivate: () => {
        chips.querySelectorAll(".filter-chip").forEach((node) => node.classList.remove("active"));
        chip.classList.add("active");
        if (label === "Installed") void showInstalled(grid, footer);
        else void loadMods(label === "Browse Modrinth" ? "All Mods" : label);
      },
    });
    chips.appendChild(chip);
  });

  // "Create a profile from this library": the button reads the folder as it is now and
  // writes it down as a named set, so a working setup can be brought back later.
  const profileBar = el("div", "profile-bar");
  const profileButton = el("button", "profile-save", "＋  Save this library as a profile");
  const profileName = el("input", "profile-name") as HTMLInputElement;
  profileName.type = "text";
  profileName.placeholder = "Profile name";
  profileName.hidden = true;
  const profileSay = el("span", "profile-say", "");
  interactive(profileButton, {
    kind: "secondary",
    label: "Save this library as a profile",
    onActivate: () => {
      profileName.hidden = false;
      profileGo.hidden = false;
      profileName.focus();
      profileSay.textContent = "";
    },
  });
  const saveProfile = async () => {
    const name = profileName.value.trim();
    if (!name) {
      profileSay.textContent = "Give the profile a name first.";
      return;
    }
    const instance = currentInstance();
    if (!instance) {
      profileSay.textContent = "No instance to read a library from.";
      return;
    }
    const mods = (await api.installedMods(instance.id)) ?? [];
    if (mods.length === 0) {
      profileSay.textContent = "This instance has no mods to save yet.";
      return;
    }
    const body = JSON.stringify({
      name,
      created: new Date().toISOString(),
      instance: instance.name,
      version: state.selectedVersion,
      loader: loaderName(),
      mods: mods.map((m) => ({ file: m.file, enabled: m.enabled })),
    });
    try {
      await api.setSetting(`mods.profile.${name}`, body);
      profileSay.textContent = `${name}: ${mods.length} mod${mods.length === 1 ? "" : "s"} saved.`;
      profileName.value = "";
      profileName.hidden = true;
      profileGo.hidden = true;
      await paintProfiles();
    } catch (error) {
      profileSay.textContent = error instanceof Error ? error.message : String(error);
    }
  };
  interactive(profileName, { kind: "secondary", label: "Profile name" });
  profileName.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void saveProfile();
    }
  });
  const profileGo = el("button", "profile-go", "Save");
  profileGo.hidden = true;
  interactive(profileGo, { kind: "primary", label: "Save the profile", onActivate: () => void saveProfile() });
  const profilesStrip = el("div", "profiles-strip");
  profileBar.append(profileButton, profileName, profileGo, profileSay, profilesStrip);

  // Every profile the player has saved, read back from the launcher's own settings.
  const paintProfiles = async () => {
    profilesStrip.innerHTML = "";
    const settings = (await api.settings()) ?? {};
    const saved = Object.entries(settings).filter(([key]) => key.startsWith("mods.profile."));
    if (saved.length === 0) return;
    profilesStrip.append(el("span", "profiles-title", "Profiles"));
    for (const [key, value] of saved.sort(([a], [b]) => a.localeCompare(b))) {
      let profile: { name?: string; mods?: { file: string; enabled: boolean }[] } = {};
      try {
        profile = JSON.parse(value);
      } catch {
        continue;
      }
      const count = profile.mods?.length ?? 0;
      const chip = el("button", "profile-chip", `${profile.name ?? key.replace("mods.profile.", "")} · ${count}`);
      interactive(chip, { kind: "chip", label: `Profile ${key}`, onActivate: () => void showProfile(profile, chip) });
      profilesStrip.append(chip);
    }
  };

  // A saved profile, next to what is in the folder right now, so the difference is plain.
  const showProfile = async (
    profile: { name?: string; version?: string; loader?: string; mods?: { file: string; enabled: boolean }[] },
    chip: HTMLElement,
  ) => {
    profilesStrip.querySelectorAll(".profile-chip").forEach((node) => node.classList.remove("active"));
    chip.classList.add("active");
    const instance = currentInstance();
    const now = instance ? ((await api.installedMods(instance.id)) ?? []).map((m) => m.file) : [];
    grid.innerHTML = "";
    footer.innerHTML = "";
    grid.classList.remove("mod-grid-empty");
    const mods = profile.mods ?? [];
    mods.forEach((entry) => {
      const here = now.includes(entry.file);
      const card = el("article", "mod-card mod-card-file");
      const body = el("div", "mod-body");
      const chips = el("div", "mod-chips");
      chips.append(el("span", "mod-chip", entry.enabled ? "on" : "off"),
        el("span", "mod-chip", here ? "in the folder" : "not in the folder"));
      body.append(el("div", "mod-title", entry.file), chips,
        el("div", "mod-desc", here
          ? "This jar is in the instance's folder now."
          : "This jar was in the folder when the profile was saved and is not there now."));
      card.append(body);
      grid.append(card);
    });
    footer.append(el("span", "", `Profile ${profile.name ?? ""}`),
      el("span", "sep", "•"), el("span", "", `${mods.length} mod${mods.length === 1 ? "" : "s"}`),
      el("span", "sep", "•"),
      el("span", "", `${profile.loader ?? loaderName()} ${profile.version ?? state.selectedVersion}`));
  };

  const grid = el("div", "mod-grid");
  const footer = el("div", "page-footer");

  // The chip's number comes from the same read the list itself uses (showInstalled sets
  // it), so opening the page asks the disk once instead of twice - the second read cost
  // another 190 ms on a press.


  // His footer: the number active, the loader and version, and a Check for Updates
  // that runs the same comparison the rail uses, so the answer is a real one.
  const paintFooter = (foot: HTMLElement, shown: number) => {
    foot.innerHTML = "";
    const check = el("button", "footer-check", "⟳  Check for Updates");
    const answer = el("span", "footer-answer", "");
    interactive(check, {
      kind: "secondary",
      label: "Check for updates",
      onActivate: () => {
        answer.textContent = "Checking…";
        answer.classList.remove("bad");
        void (async () => {
          if (!inTauri()) {
            answer.textContent = "the Rust side is not running in this window, so nothing can be checked here";
            answer.classList.add("bad");
            return;
          }
          try {
            const updates = (await api.modUpdates()) ?? [];
            answer.textContent = updates.length === 0
              ? "everything is up to date"
              : `${updates.length} update${updates.length === 1 ? "" : "s"} available`;
          } catch (error) {
            answer.textContent = error instanceof Error ? error.message : String(error);
            answer.classList.add("bad");
          }
        })();
      },
    });
    // "Active" is only true of the folder. This list is what Modrinth returned for the
    // chosen chip, so it says how many are listed; the Installed view is the one that
    // counts jars on disk and says how many are on.
    foot.append(
      el("span", "", `${shown} mod${shown === 1 ? "" : "s"} listed`),
      el("span", "sep", "•"),
      el("span", "", `${loaderName()} ${state.selectedVersion}`),
      el("span", "sep", "•"),
      check,
      answer,
    );
  };

  const fillBrowse = (target: HTMLElement, foot: HTMLElement) => {
    const q = search.value.trim().toLowerCase();
    target.innerHTML = "";
    const shown = state.mods
      .filter((m) => !q || m.title.toLowerCase().includes(q) || (m.description || "").toLowerCase().includes(q));
    shown.forEach((m) => target.appendChild(modCard(m)));
    foot.innerHTML = "";
    if (shown.length === 0) {
      target.classList.add("mod-grid-empty");
      const box = el("div", "panel-empty");
      box.append(el("strong", "", "No mods match that search"),
        el("span", "", "Clear the search box to see the list again."));
      target.append(box);
    }
    paintFooter(foot, shown.length);
    requestAnimationFrame(() => fitRowsOnResize(target, 9, 112, ".mod-card"));
  };
  // The library is what opens: the jars on disk, not a search that comes back empty when
  // Modrinth cannot be reached. #Mods/installed says the same thing for the runner.
  void showInstalled(grid, footer);
  void paintProfiles();

  // A chip is a real question to Modrinth: the list behind it is that query's answer,
  // and when Modrinth cannot be reached the grid says so instead of showing the
  // previous chip's mods as if they were this one's.
  const loadMods = async (label: string) => {
    grid.innerHTML = "";
    grid.classList.add("mod-grid-empty");
    footer.innerHTML = "";
    footer.append(el("span", "", `Reading Modrinth for ${label.toLowerCase()}…`));
    const data = await modrinth(MOD_FILTERS[label] ?? MOD_FILTERS["All Mods"]);
    if (!data?.hits) {
      state.mods = [];
      grid.innerHTML = "";
      const box = el("div", "panel-empty");
      box.append(el("strong", "", "Modrinth could not be reached"),
        el("span", "", "The list comes from Modrinth when a chip is chosen; with no answer the grid stays empty rather than showing a list that is not real."));
      grid.append(box);
      footer.innerHTML = "";
      paintFooter(footer, 0);
      return;
    }
    state.mods = data.hits;
    grid.classList.remove("mod-grid-empty");
    fillBrowse(grid, footer);
  };

  search.addEventListener("input", () => {
    if (installedChip?.classList.contains("active")) {
      void showInstalled(grid, footer);
      return;
    }
    fillBrowse(grid, footer);
  });

  main.append(head, toolbar, profileBar, chips, grid, foldFade(false), footer);
  return main;
}

// -------------------------------------------------------------- servers

function versionRange(raw?: string): string {
  if (!raw) return "";
  const range = String(raw).match(/(\d+(?:\.\d+)*(?:\.[xX])?\+?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)*(?:\.[xX])?\+?)/);
  if (range) return `Versions ${range[1]} to ${range[2]}`;
  const single = String(raw).match(/\d+(?:\.\d+)*(?:\.[xX])?\+?/);
  return single ? `Versions ${single[0]}` : "";
}

function serverRow(server: ServerStatus): HTMLElement {
  // His server browser is a list of rows, not a grid of cards: one row per server
  // with the name and motd on the left, the real player count and ping beside it,
  // JOIN at the right and the row's own menu after that.
  const card = el("article", "server-card server-row" + (server.online ? " online" : ""));

  const icon = el("div", "server-icon");
  if (server.icon) {
    const img = el("img", "server-favicon") as HTMLImageElement;
    img.src = server.icon;
    img.alt = "";
    icon.appendChild(img);
  } else {
    icon.textContent = (server.host.replace(/^www\./, "")[0] || "?").toUpperCase();
  }

  const info = el("div", "server-info");
  const nameLine = el("div", "server-name-line");
  nameLine.append(el("span", "server-host", server.host));
  if (server.online) nameLine.append(el("span", "server-badge", "Online"));
  const motd = el("div", "server-motd",
    server.motd ? decodeEntities(server.motd) : (server.online ? "" : "AClient could not reach this address."));
  info.append(nameLine, motd);

  const players = server.players ?? 0;
  const slots = server.max ?? 0;
  const oversubscribed = slots > 0 && players > slots;
  const counts = el("div", "server-counts");
  counts.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M5.5 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm5.2.3a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM1.5 13.5c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6zM11 9.9c1.9.2 3.5 1.4 3.5 3.6h-3.4c0-1.4-.5-2.6-1.4-3.4.4-.1.9-.2 1.3-.2z" fill="currentColor"/></svg>
    <b>${server.online ? fmt.format(players) : "Offline"}</b>
    <span>${server.online ? (slots > 0 && !oversubscribed ? `/ ${fmt.format(slots)}` : "") : ""}</span>`;

  const ping = el("div", "server-ping");
  const latency = server.latency ?? 0;
  const level = !server.online ? 0 : latency < 80 ? 3 : latency < 200 ? 2 : 1;
  for (let i = 0; i < 3; i++) {
    const bar = el("i", "ping-bar" + (i < level ? " on" : ""));
    bar.style.height = `${5 + i * 3}px`;
    ping.appendChild(bar);
  }
  // The proxy reports 0 when it has no measurement; a "0ms" would be a claim it
  // did not make, so nothing is drawn there.
  ping.append(el("span", "ping-ms", server.online ? (latency > 0 ? `${latency}ms` : "") : "—"));

  const join = el("button", "server-join", server.online ? "JOIN" : "Check again");
  const checkLine = el("div", "server-check");
  interactive(join, {
    kind: "secondary",
    label: `Join ${server.host}`,
    onActivate: () => {
      if (!inTauri()) {
        checkLine.textContent = "The Rust side is not running in this window, so the check cannot run here.";
        return;
      }
      checkLine.textContent = "Checking…";
      api
        .serverCheck(server.host, state.selectedVersion)
        .then((result) => {
          checkLine.textContent = result.message;
          checkLine.classList.toggle("bad", !result.matches);
        })
        .catch((error) => {
          checkLine.textContent = String(error instanceof Error ? error.message : error);
          checkLine.classList.add("bad");
        });
    },
  });

  const more = el("button", "server-more", "⋮");
  more.setAttribute("aria-label", `More for ${server.host}`);
  interactive(more, { kind: "chip", label: `More options for ${server.host}` });

  const versions = server.online ? versionRange(server.version) : "";
  card.append(icon, info, counts, ping, join, more, checkLine);
  card.title = server.online
    ? `${versions || "Version range unknown"}${latency ? ` · ${latency} ms` : ""}`
    : "offline or unreachable";
  interactive(card, { kind: "card", label: `${server.host}, ${server.online ? "online" : "offline"}` });
  return card;
}

// Public servers AClient pings on first open, so the screen shows real status
// rather than an empty list. They are real, and the ping is real; nothing here is
// a placeholder number.
// Real public servers, pinged live through the proxy. Nothing invented: if one of
// them stops answering it shows as offline instead of being hidden.
const FEATURED = [
  "play.cubecraft.net",
  "play.originrealms.com",
  "play.wynncraft.com",
  "mc.minehut.com",
  "play.pika-network.net",
  "play.manacube.com",
];

// ---------------------------------------------------------------- Versions

/// The loader's own name, taken from an instance row rather than from the picker.
function loaderLabel(loader: string): string {
  const key = (loader || "vanilla").toLowerCase();
  if (key === "neoforge") return "NeoForge";
  if (key === "forge") return "Forge";
  if (key === "fabric") return "Fabric";
  return "Vanilla";
}

/// One isometric block, the same three faces every time, so a column of marks reads as
/// one family. The colours are AClient's own: the shipped app carries no Mojang texture
/// and no other project's logo, so each kind of version gets a drawing instead.
function cubeMark(top: string, left: string, right: string): string {
  return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
    <path d="M20 4 36.5 13 20 22 3.5 13z" fill="${top}"/>
    <path d="M3.5 13 20 22v14L3.5 27z" fill="${left}"/>
    <path d="M36.5 13 20 22v14l16.5-9z" fill="${right}"/></svg>`;
}

function versionMark(loader: string, version: string): string {
  const key = (loader || "vanilla").toLowerCase();
  if (key === "fabric") {
    // A woven square: cloth on a frame, so a modded version is told apart from vanilla
    // at a glance without borrowing anyone's logo.
    return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
      <rect x="5" y="6" width="30" height="28" rx="4" fill="#efe6cf"/>
      <path d="M5 13h30M5 21h30M5 29h30M12 6v28M20 6v28M28 6v28" stroke="#c9bda0" stroke-width="1.5"/>
      <path d="M5 17h30" stroke="#8f7f5f" stroke-width="2"/></svg>`;
  }
  if (key === "forge" || key === "neoforge") {
    const accent = key === "neoforge" ? "#ff9d4d" : "#9aa3ad";
    return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
      <path d="M9 10h22v4h-5l-2.4 5H27v3H13v-3h3.4L14 14H9z" fill="#b9c3cf"/>
      <path d="M9 10h22v2.2H9z" fill="${accent}"/>
      <path d="M12 24h16l2.2 6H9.8z" fill="#8b95a1"/></svg>`;
  }
  const snapshot = /snapshot|pre|rc|^\d\d[a-z]\d\d[a-z]$/i.test(version);
  return snapshot
    ? cubeMark("#9aa3ad", "#7d858f", "#5d646c")
    : cubeMark("#6fbf5f", "#7a5334", "#5b3d26");
}

/// Bytes as a player reads them. A fresh instance is 0 MB until the files land, and it
/// says so rather than rounding up to something that was never downloaded.
function bytesText(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function installedOn(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  // The time matters here: a launcher names every instance of a version the same, so
  // two installs of 26.4.1 read as one duplicated row until the minute they were made
  // tells them apart.
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}

// His Versions Manager (37718-*.jpg): the title and breadcrumb, the install and refresh
// controls, one search row, five filter chips, a panel header that counts the installed
// versions and measures the storage, two columns of version cards, and a bar along the
// bottom that names the folder and launches the selected one. Every row here is a real
// instance in the launcher's database and every size is the folder measured on disk.
function versions(): HTMLElement {
  const main = el("main", "page page-fill page-versions");
  main.style.setProperty(
    "--stage-image",
    state.screenshot && state.screenshot !== stageArt ? `url(${state.screenshot})` : `url(${worldArt})`,
  );

  const head = el("div", "page-head page-head-fill");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Versions"), el("p", "page-sub", "Home › Versions Manager"));
  const headActions = el("div", "versions-head-actions");
  const installButton = el("button", "add-mod", "+  Install New Version");
  const refreshButton = el("button", "versions-refresh");
  refreshButton.setAttribute("aria-label", "Refresh the list");
  refreshButton.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d="M13.2 8a5.2 5.2 0 1 1-1.7-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M13.2 2.4v3h-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  headActions.append(installButton, refreshButton);
  head.append(titles, headActions);

  const bar = el("div", "toolbar versions-search-row");
  const search = el("input", "search versions-search") as HTMLInputElement;
  search.type = "search";
  search.placeholder = "Search versions (e.g. 1.21, 1.20.4, snapshot)…";
  bar.append(search);

  const chips = el("div", "chips versions-chips");
  const panel = el("section", "versions-panel");
  const panelHead = el("div", "versions-panel-head");
  const count = el("span", "versions-count", "");
  const tools = el("div", "versions-tools");
  const check = el("button", "footer-check", "⟳  Check for Updates");
  const answer = el("span", "footer-answer", "");
  const storage = el("span", "versions-storage", "");
  tools.append(check, storage);
  panelHead.append(count, tools);

  const grid = el("div", "version-grid");
  panel.append(panelHead, grid);

  const bottom = el("div", "versions-bottom");
  // The label stays whole and only the path is ever elided: a chip that read
  // "Local Folde..." hid the one word that said what the chip was.
  const folderLabel = el("span", "versions-folder-label", "Local Folder:");
  const folder = el("span", "versions-folder-text", "");
  const folderBox = el("span", "versions-folder");
  folderBox.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
    <path d="M1.8 4.2h4l1.2 1.4h7.2v6.6a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1z" fill="currentColor" opacity="0.85"/></svg>`;
  folderBox.append(folderLabel, folder);
  const selectedText = el("span", "versions-selected", "");
  const playSelected = el("button", "play-selected", "▶  PLAY SELECTED");
  bottom.append(folderBox, selectedText, playSelected);

  let kind = "All";
  let query = "";
  let selectedId = state.instances[0]?.id ?? "";
  let installing = false;

  const matchesKind = (instance: Instance): boolean => {
    const loader = (instance.loader || "vanilla").toLowerCase();
    const isModded = loader !== "vanilla";
    const isSnapshot = /snapshot|pre|rc|^\d\d[a-z]\d\d[a-z]$/i.test(instance.version);
    if (kind === "Releases") return !isSnapshot && !isModded;
    if (kind === "Snapshots") return isSnapshot;
    if (kind === "Modded") return isModded;
    return true;
  };

  const matchesQuery = (instance: Instance): boolean => {
    if (!query) return true;
    const haystack = `${instance.name} ${instance.version} ${loaderLabel(instance.loader)}`.toLowerCase();
    return haystack.includes(query);
  };

  const paintBottom = () => {
    const chosen = state.instances.find((instance) => instance.id === selectedId);
    if (!chosen) {
      selectedText.textContent = state.instances.length
        ? "Nothing selected"
        : "No version installed yet";
      playSelected.classList.add("off");
      return;
    }
    selectedText.innerHTML = `<span class="versions-selected-label">Selected:</span> ${loaderLabel(chosen.loader)} ${chosen.version}`
      + ` <span class="versions-ready"><span class="sep">•</span> Ready to launch</span>`;
    playSelected.classList.remove("off");
  };

  const launch = async (instance: Instance, where: HTMLElement) => {
    where.classList.add("busy");
    try {
      const result = await api.launch(instance.id);
      where.classList.remove("busy");
      selectedText.innerHTML = `<span class="versions-selected-label">Running:</span> ${loaderLabel(instance.loader)} ${instance.version} <span class="sep">•</span> pid ${result.pid}`;
    } catch (error) {
      where.classList.remove("busy");
      const message = error instanceof Error ? error.message : String(error);
      selectedText.innerHTML = `<span class="versions-selected-label bad">Not launched:</span> ${message}`;
    }
  };

  const cardFor = (instance: Instance): HTMLElement => {
    const card = el("article", "version-card" + (instance.id === selectedId ? " selected" : ""));
    const mark = el("div", "version-mark");
    mark.innerHTML = versionMark(instance.loader, instance.version);
    const body = el("div", "version-body");
    const name = el("div", "version-name", `${loaderLabel(instance.loader)} ${instance.version}`);
    const row = el("div", "version-chips");
    row.append(el("span", "vchip installed", "Installed"));
    row.append(el("span", "vchip", loaderLabel(instance.loader)));
    if ((instance.loader || "vanilla").toLowerCase() !== "vanilla") {
      row.append(el("span", "vchip modded", "Modded"));
    }
    // The folder is the instance's identity on disk: the launcher names every instance
    // of a version the same, so two installs of 26.4.1 read as one duplicated row
    // until the card says which folder it is. The full id is the tooltip.
    const folderId = instance.id ?? "";
    const metaBits = [installedOn(instance.created_at) ? `Installed on: ${installedOn(instance.created_at)}` : "",
      bytesText(instance.size_bytes ?? 0),
      folderId ? `Folder ${folderId}` : ""].filter(Boolean);
    const meta = el("div", "version-meta", metaBits.join("  ·  "));
    if (instance.id) meta.title = `instances\\${instance.id}`;
    const actions = el("div", "version-actions");
    const play = el("button", "vplay", "▶  PLAY");
    interactive(play, {
      kind: "primary",
      label: `Play ${name.textContent}`,
      onActivate: () => { void launch(instance, play); },
    });
    const settingsButton = el("button", "vghost", "Settings");
    interactive(settingsButton, {
      kind: "secondary",
      label: "Open the settings the game starts with",
      onActivate: () => {
        state.screen = "Settings";
        location.hash = "Settings";
        render();
      },
    });
    const uninstall = el("button", "vdanger", "Uninstall");
    interactive(uninstall, {
      kind: "secondary",
      label: `Uninstall ${name.textContent}`,
      onActivate: () => {
        // One press asks, the second press removes: the folder and the row go together.
        if (uninstall.dataset.armed !== "1") {
          uninstall.dataset.armed = "1";
          uninstall.textContent = "Remove?";
          selectedText.innerHTML = `<span class="versions-selected-label">Uninstall:</span> press Remove? to delete ${loaderLabel(instance.loader)} ${instance.version} and its folder`;
          return;
        }
        void (async () => {
          try {
            await api.deleteInstance(instance.id);
            state.instances = (await api.instances()) ?? state.instances.filter((i) => i.id !== instance.id);
            if (selectedId === instance.id) selectedId = state.instances[0]?.id ?? "";
            draw();
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            selectedText.innerHTML = `<span class="versions-selected-label bad">Not removed:</span> ${message}`;
          }
        })();
      },
    });
    actions.append(play, settingsButton, uninstall);
    body.append(name, row, meta, actions);
    card.append(mark, body);
    card.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("button")) return;
      selectedId = instance.id;
      grid.querySelectorAll(".version-card").forEach((node) => node.classList.remove("selected"));
      card.classList.add("selected");
      paintBottom();
    });
    return card;
  };

  // The install list is the launcher's own version list, filtered by the same search
  // box: picking a row creates the instance with the loader the Home pill is set to,
  // and the game files land the first time it is played.
  const installPanel = el("div", "install-panel");
  installPanel.hidden = true;

  const paintInstall = () => {
    installPanel.innerHTML = "";
    const title = el("div", "install-head");
    title.append(el("strong", "", `Install a version · ${loaderName()}`),
      el("span", "install-hint", "Files download on first play"));
    installPanel.append(title);
    const list = el("div", "install-list");
    const candidates = state.versions
      .filter((v) => (state.settings.show_snapshots === "1" ? v.type !== "old_alpha" && v.type !== "old_beta" : v.type === "release"))
      .filter((v) => !query || v.id.toLowerCase().includes(query))
      .slice(0, 24);
    if (!candidates.length) {
      list.append(el("div", "panel-empty", "No version matches that search."));
    }
    candidates.forEach((version) => {
      const row = el("div", "install-row");
      const mark = el("div", "version-mark small");
      mark.innerHTML = versionMark(state.loader, version.id);
      const text = el("div", "install-text");
      text.append(el("div", "install-name", version.id),
        el("div", "install-meta", `${version.type === "release" ? "Release" : version.type === "snapshot" ? "Snapshot" : version.type} · ${new Date(version.releaseTime).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`));
      const button = el("button", "vghost", "Install");
      interactive(button, {
        kind: "secondary",
        label: `Install ${version.id}`,
        onActivate: () => {
          void (async () => {
            button.textContent = "Installing…";
            try {
              const id = await api.createInstance(`${loaderName()} ${version.id}`, version.id, state.loader);
              state.instances = (await api.instances()) ?? state.instances;
              selectedId = id;
              installing = false;
              installPanel.hidden = true;
              installButton.textContent = "+  Install New Version";
              draw();
            } catch (error) {
              button.textContent = "Install";
              const message = error instanceof Error ? error.message : String(error);
              selectedText.innerHTML = `<span class="versions-selected-label bad">Not installed:</span> ${message}`;
            }
          })();
        },
      });
      row.append(mark, text, button);
      list.append(row);
    });
    installPanel.append(list);
  };

  const draw = () => {
    const shown = state.instances.filter((instance) => matchesKind(instance) && matchesQuery(instance));
    count.textContent = `Installed Versions (${state.instances.length})`;

    const total = state.instances.reduce((sum, instance) => sum + (instance.size_bytes ?? 0), 0);
    const majors = [...new Set(state.instances.map((i) => i.java_major).filter((m): m is number => typeof m === "number"))]
      .sort((a, b) => a - b);
    const javaShown = majors.length ? majors.join(", ") : state.java.length
      ? [...new Set(state.java.map((j) => j.major))].sort((a, b) => a - b).join(", ")
      : "";
    storage.textContent = javaShown
      ? `Minecraft Storage: ${bytesText(total)} / Java ${javaShown}`
      : `Minecraft Storage: ${bytesText(total)}`;

    grid.innerHTML = "";
    if (!state.instances.length) {
      const empty = el("div", "panel-empty versions-empty");
      empty.append(el("strong", "", "No version installed yet"),
        el("span", "", "Install one from the button above, and it appears here with its real size on disk."));
      grid.append(empty);
    } else if (!shown.length) {
      grid.append(el("div", "panel-empty versions-empty", "Nothing matches that search or filter."));
    } else {
      shown.forEach((instance) => grid.append(cardFor(instance)));
    }
    if (installing) paintInstall();
    paintBottom();
  };

  ["All", "Releases", "Snapshots", "Modded", "Installed"].forEach((label, index) => {
    const chip = el("button", "filter-chip" + (index === 0 ? " active" : ""), label);
    interactive(chip, {
      kind: "chip",
      label,
      onActivate: () => {
        chips.querySelectorAll(".filter-chip").forEach((node) => node.classList.remove("active"));
        chip.classList.add("active");
        kind = label;
        draw();
      },
    });
    chips.append(chip);
  });

  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    draw();
  });

  interactive(installButton, {
    kind: "primary",
    label: "Install a new version",
    onActivate: () => {
      installing = !installing;
      installPanel.hidden = !installing;
      installButton.textContent = installing ? "×  Close" : "+  Install New Version";
      if (installing) {
        paintInstall();
        if (!installPanel.isConnected) panel.before(installPanel);
      }
    },
  });

  interactive(refreshButton, {
    kind: "secondary",
    label: "Refresh the installed versions",
    onActivate: () => {
      void (async () => {
        refreshButton.classList.add("busy");
        if (inTauri()) state.instances = (await api.instances()) ?? state.instances;
        refreshButton.classList.remove("busy");
        draw();
      })();
    },
  });

  interactive(check, {
    kind: "secondary",
    label: "Check for updates",
    onActivate: () => {
      answer.classList.remove("bad");
      const newest = state.versions.find((v) => v.type === "release");
      if (!newest) {
        answer.textContent = "the version list is not loaded yet";
        answer.classList.add("bad");
        return;
      }
      const behind = state.instances.filter((instance) => instance.version !== newest.id);
      answer.textContent = behind.length === 0
        ? `everything is on ${newest.id}`
        : `${behind.length} of ${state.instances.length} behind ${newest.id}`;
    },
  });

  interactive(playSelected, {
    kind: "primary",
    label: "Play the selected version",
    onActivate: () => {
      const chosen = state.instances.find((instance) => instance.id === selectedId);
      if (!chosen) return;
      void launch(chosen, playSelected);
    },
  });

  // The folder comes from the launcher itself, so it names the path on this machine and
  // not a path out of a drawing.
  void (async () => {
    const root = await api.instancesRoot();
    // The chip has room for the end of the path, not the whole of it: "C:\Users\..." tells
    // a player nothing, "...\AClient\instances" tells them where their versions are. The
    // whole path is the chip's tooltip.
    if (root) {
      // The chip has room for the end of the path and not the whole of it, and an
      // ellipsis on the left reads as a cut. The last two segments say where the
      // versions are; the whole path is the chip's tooltip.
      const parts = root.split(/[\\/]/).filter(Boolean);
      folder.textContent = parts.length > 2 ? parts.slice(-2).join("\\") : root;
      folderBox.title = root;
    } else {
      folder.textContent = "shown in the packaged app";
    }
    if (!inTauri()) {
      // The dev server has no Rust process, so nothing can be listed here; say so
      // instead of drawing an empty manager that looks broken.
      count.textContent = "Installed Versions (0)";
      storage.textContent = "Minecraft Storage: not readable in this window";
    }
  })();

  draw();
  main.append(head, bar, chips, panel, bottom);
  // Dev only: #Versions?install opens the install list for a photograph of it. The
  // packaged app never takes this path.
  if (import.meta.env.DEV && location.search.includes("install")) {
    installing = true;
    installPanel.hidden = false;
    installButton.textContent = "×  Close";
    paintInstall();
    panel.before(installPanel);
  }
  return main;
}

function servers(): HTMLElement {
  const main = el("main", "page");
  // The same head the Mods screen uses: the titles take the width they need and the
  // account chip sits beside them. With the plain head the chip overlays the subtitle,
  // which cut it off mid-word at "versi...".
  const head = el("div", "page-head page-head-fill");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Servers"),
    el("p", "page-sub", "AClient checks a server before you join: ping, version and loader"));
  head.append(titles);

  const toolbar = el("div", "toolbar");
  const input = el("input", "search") as HTMLInputElement;
  input.placeholder = "Server address";
  const check = el("button", "button", "Check");
  toolbar.append(input, check);

  const list = el("div", "server-list");
  const refresh = () => {
    list.innerHTML = "";
    paintState();
    if (!state.servers.length) {
      list.appendChild(el("div", "panel-empty", "No servers yet. Type an address and AClient pings it for real before it goes in the list."));
      return;
    }
    state.servers.forEach((s) => list.appendChild(serverRow(s)));
  };

  const ping = async () => {
    const host = input.value.trim();
    if (!host) return;
    check.textContent = "Checking…";
    const result = await getJSON(`/api/server/${encodeURIComponent(host)}`,
      `https://api.mcsrvstat.us/3/${encodeURIComponent(host)}`);
    check.textContent = "Check";
    if (!result) return;
    state.servers.unshift({
      host,
      online: Boolean(result.online),
      players: result.players?.online,
      max: result.players?.max,
      version: result.version,
      motd: result.motd?.clean?.join(" "),
      icon: result.icon,
    });
    refresh();
  };
  interactive(check, { kind: "secondary", label: "Check server", onActivate: ping });
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") ping(); });

  // His screen closes with a bar along the bottom of the stage: a star at the left,
  // Direct Connect, and the real state of the list at the right.
  const footer = el("div", "server-footer");
  const star = el("button", "server-star", "★");
  star.setAttribute("aria-label", "Favourite servers");
  interactive(star, { kind: "chip", label: "Favourite servers" });
  const direct = el("button", "server-direct", "Direct Connect");
  interactive(direct, { kind: "secondary", label: "Direct Connect" });
  const stateLine = el("div", "server-footer-state");
  // Declared before refresh() runs: refresh paints this line, and a const arrow
  // defined further down would still be in its dead zone on the first call.
  const paintState = () => {
    const online = state.servers.filter((entry) => entry.online).length;
    const total = state.servers.length;
    stateLine.innerHTML = "";
    stateLine.append(
      el("span", "server-footer-count", `${online} of ${total} servers online`),
      el("span", "sep", "•"),
      el("span", "server-footer-ping", "Ping: live"),
    );
  };
  paintState();
  footer.append(star, direct, stateLine);
  main.append(head, toolbar, list, footer);
  refresh();

  if (!state.servers.length) {
    void Promise.all(FEATURED.map(async (host) => {
      const result = await getJSON(`/api/server/${encodeURIComponent(host)}`,
        `https://api.mcsrvstat.us/3/${encodeURIComponent(host)}`);
      if (!result) return;
      state.servers.push({
        host,
        online: Boolean(result.online),
        players: result.players?.online,
        max: result.players?.max,
        version: result.version,
        motd: result.motd?.clean?.join(" "),
        icon: result.icon,
      });
      refresh();
    }));
  }
  return main;
}

// ------------------------------------------------------------- downloads

// His wardrobe screen is gone: he asked for Cosmetics out of the launcher on 26 Dec,
// and Downloads - which his older window carried in that slot - is what replaced it.
// Everything below reads the launcher's own folder, so the screen lists files that are
// really on the machine: no row for a download that never happened.

const DOWNLOAD_FILTERS: [string, DownloadRow["kind"][]][] = [
  ["All", ["version", "java", "mod", "libraries", "assets"]],
  ["Versions", ["version"]],
  ["Java", ["java"]],
  ["Mods", ["mod"]],
  ["Libraries & assets", ["libraries", "assets"]],
];

const CUBE_MARK = "M12 3 21 8v8l-9 5-9-5V8zm0 2.3L5.4 9 12 12.7 18.6 9zM5 10.6v4.6l6 3.4v-4.6zm14 0-6 3.4v4.6l6-3.4z";
const JAVA_MARK = "M9.5 3h5v1.6h-5zM8 6h8l-.9 5.4a3.1 3.1 0 0 1-6.2 0zM6.5 13h11v1.8a3.2 3.2 0 0 1-3.2 3.2H9.7A3.2 3.2 0 0 1 6.5 14.8zM5 19.4h14V21H5z";

function sizeLabel(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function dateLabel(ms: number): string {
  if (!ms) return "";
  const when = new Date(ms);
  return `${when.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} ` +
    when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/// What AClient has fetched onto this machine, where each thing sits, and how big it is.
/// A row opens the folder the file is in, so the screen answers "where did it go" by
/// taking the player there rather than naming a path and stopping.
function downloads(): HTMLElement {
  const main = el("main", "page page-downloads");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Downloads"),
    el("p", "page-sub", "What AClient has fetched, and where it sits."));
  main.append(titles);

  const chips = el("div", "chips downloads-chips");
  const list = el("div", "download-list");
  // The tiles under the list are the same numbers the rows add up to, so a short list
  // still fills the screen with something true: what each kind of download costs on
  // this machine, and how much of it there is.
  const totals = el("div", "download-totals");
  const footer = el("div", "page-footer downloads-foot");
  main.append(chips, list, totals, footer);

  let filter = "All";
  let rows: DownloadRow[] = [];
  let root = "";

  const markFor = (kind: DownloadRow["kind"]) => {
    if (kind === "version") return NAV.find(([label]) => label === "Versions")![1];
    if (kind === "mod") return NAV.find(([label]) => label === "Mods")![1];
    if (kind === "java") return JAVA_MARK;
    return CUBE_MARK;
  };

  const note = (title: string, line: string) => {
    const box = el("div", "panel-empty download-empty");
    box.append(el("strong", "", title), el("span", "", line));
    return box;
  };

  const draw = () => {
    list.innerHTML = "";
    const kinds = DOWNLOAD_FILTERS.find(([label]) => label === filter)?.[1] ?? [];
    const shown = rows.filter((row) => kinds.includes(row.kind));
    chips.querySelectorAll(".filter-chip").forEach((node) => {
      node.classList.toggle("active", node.textContent === filter);
    });

    if (!shown.length) {
      list.append(rows.length
        ? note(`Nothing under ${filter.toLowerCase()} yet`, "The other tabs still list what AClient fetched.")
        : note("Nothing downloaded yet", "Install a version from Versions and everything it fetches is listed here."));
    }

    shown.forEach((row) => {
      const item = el("div", "download-row");
      const mark = el("span", "download-mark kind-" + row.kind);
      mark.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="${markFor(row.kind)}"/></svg>`;
      const body = el("div", "download-body");
      const detail = el("span", "download-path", row.path);
      detail.title = row.path;
      body.append(el("span", "download-name", row.name),
        el("span", "download-what", row.detail), detail);
      item.append(mark, body, el("span", "download-size", sizeLabel(row.bytes)),
        el("span", "download-date", dateLabel(row.modified_ms)));
      interactive(item, {
        kind: "card",
        label: `${row.name}, ${sizeLabel(row.bytes)}, open its folder`,
        onActivate: () => {
          void (async () => {
            try {
              await api.openDownload(row.path);
            } catch (error) {
              footer.textContent = error instanceof Error ? error.message : String(error);
            }
          })();
        },
      });
      list.append(item);
    });

    const kindsOf = (wanted: DownloadRow["kind"][]) => rows.filter((row) => wanted.includes(row.kind));
    const sumOf = (of: DownloadRow[]) => of.reduce((sum, row) => sum + row.bytes, 0);
    // The space under the list is a storage bar in the proportions really on the disk,
    // with one line naming each kind. Four tiles could not hold their own names at the
    // packaged width - they came out "V...", "J...", "L..." - and a cut name is worse
    // than no tile at all.
    const shares: [string, DownloadRow["kind"][], string][] = [
      ["Versions", ["version"], "#35e3f0"],
      ["Java", ["java"], "#ffcf6b"],
      ["Libraries & assets", ["libraries", "assets"], "#9fb0c4"],
      ["Mods", ["mod"], "#b483ff"],
    ];
    totals.innerHTML = "";
    const bar = el("div", "download-bar");
    const legend = el("div", "download-legend");
    const whole = rows.reduce((sum, row) => sum + row.bytes, 0);
    shares.forEach(([label, wanted, colour]) => {
      const bytes = sumOf(kindsOf(wanted));
      if (!bytes) return;
      const piece = el("span", "download-bar-piece");
      piece.style.background = colour;
      piece.style.flex = `${Math.max(bytes, whole * 0.012)} 1 0`;
      bar.append(piece);
      const item = el("span", "download-legend-item");
      const dot = el("span", "download-legend-dot");
      dot.style.background = colour;
      item.append(dot, el("span", "download-legend-name", label),
        el("span", "download-legend-value", sizeLabel(bytes)));
      legend.append(item);
    });
    if (bar.childElementCount) totals.append(bar, legend);

    const total = shown.reduce((sum, row) => sum + row.bytes, 0);
    footer.innerHTML = "";
    footer.append(
      el("span", "", `${shown.length} item${shown.length === 1 ? "" : "s"}`),
      el("span", "sep", "•"),
      el("span", "", `${sizeLabel(total)} on disk`),
    );
    if (root) {
      const parts = root.split(/[\\/]/).filter(Boolean);
      const where = el("span", "download-root", parts.length > 1 ? parts.slice(-2).join("\\") : root);
      where.title = root;
      footer.append(el("span", "sep", "•"), where);
    }
    rovingGroup(list, ".download-row");
  };

  DOWNLOAD_FILTERS.forEach(([label], index) => {
    const chip = el("button", "filter-chip" + (index === 0 ? " active" : ""), label);
    interactive(chip, { kind: "chip", label, onActivate: () => { filter = label; draw(); } });
    chips.append(chip);
  });

  void (async () => {
    if (!inTauri()) {
      list.append(note("The list comes from the launcher",
        "This window is not running behind AClient, so it cannot read what the launcher fetched."));
      totals.classList.add("empty");
      footer.append(el("span", "", "Nothing counted: the launcher's own folder is not readable from this window."));
      return;
    }
    try {
      const answer = await api.downloads();
      if (!answer) {
        list.append(note("The launcher answered with nothing",
          "Its folder could not be listed this time, so there is nothing honest to show."));
        return;
      }
      rows = answer.rows;
      root = answer.root;
    } catch (error) {
      list.append(note("The launcher's folder could not be read",
        error instanceof Error ? error.message : String(error)));
      return;
    }
    draw();
  })();

  return main;
}

// -------------------------------------------------------------- settings

// Every value on this screen is stored in the launcher's own database, one row per
// key, and the launch path reads the same rows. What the screen shows is therefore
// what the game starts with, not a copy of it.
const SETTING_DEFAULTS: Record<string, string> = {
  memory_mb: "6144",
  jvm_args: "",
  width: "1280",
  height: "720",
  fullscreen: "0",
  close_on_launch: "0",
  show_snapshots: "0",
  discord_rpc: "0",
  auto_update: "1",
  tray: "0",
  java_path: "",
  keep_log: "0",
  reopen_on_exit: "0",
};

/// What a card that shows only the first few of something is hiding, so a player never
/// thinks an entry vanished: "3 of 12 instances".
function countLine(shown: number, total: number, noun: string, where: string): HTMLElement {
  const line = el("p", "set-note set-count-line", "");
  line.textContent = `${shown} of ${total} ${noun}${where ? ` \u00b7 ${where}` : ""}`;
  return line;
}

function settingValue(key: string): string {
  return state.settings[key] ?? SETTING_DEFAULTS[key] ?? "";
}

function gb(megabytes: number): string {
  return `${(megabytes / 1024).toFixed(1)} GB`;
}

/// A switch that is part of the Settings form: it moves now and is written when the
/// player saves, which is what "Save changes" promises.
function settingSwitch(key: string, label: string): HTMLElement {
  const on = settingValue(key) === "1";
  const toggle = el("button", "set-toggle" + (on ? " on" : ""), "");
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", on ? "true" : "false");
  toggle.dataset.setting = key;
  interactive(toggle, {
    kind: "toggle",
    label,
    onActivate: () => {
      const next = !toggle.classList.contains("on");
      toggle.classList.toggle("on", next);
      toggle.setAttribute("aria-checked", next ? "true" : "false");
    },
  });
  return toggle;
}

function settingCard(title: string, ...children: HTMLElement[]): HTMLElement {
  const card = el("section", "set-card");
  card.append(el("h2", "set-card-title", title), ...children);
  return card;
}

function numberField(key: string, width = 74): HTMLInputElement {
  const input = el("input", "set-input set-number") as HTMLInputElement;
  input.type = "number";
  input.value = settingValue(key);
  input.dataset.setting = key;
  input.style.width = `${width}px`;
  return input;
}

function textField(key: string, placeholder: string): HTMLInputElement {
  const input = el("input", "set-input", "") as HTMLInputElement;
  input.value = settingValue(key);
  input.placeholder = placeholder;
  input.dataset.setting = key;
  return input;
}

// ---------------------------------------------------------------- panes

function settingsGeneral(): HTMLElement {
  const pane = el("div", "set-pane");
  const about = settingCard("About AClient");
  [
    ["Version", "26.4.1"],
    ["Licence", "GPL-3.0"],
    ["Loaders", "Fabric, NeoForge, Forge \u00b7 1.19 to 26.4.1"],
    ["Source", "github.com/ahmohu123-ctrl/AClient"],
  ].forEach(([key, value]) => {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", key), el("span", "set-value", value));
    about.append(row);
  });

  const ui = settingCard("Interface");
  const language = el("div", "set-row");
  language.append(
    el("span", "set-label", "Language"),
    el("span", "set-value", "English"),
    el("span", "set-note", "The only language this build ships"),
  );
  ui.append(language);

  const lists = settingCard("Version Lists");
  const snapshots = el("div", "set-row");
  snapshots.append(el("span", "set-label", "Show snapshots in version lists"),
    settingSwitch("show_snapshots", "Show snapshots in version lists"));
  lists.append(snapshots);

  pane.append(about, ui, lists);
  return pane;
}

function settingsPerformance(): HTMLElement {
  const pane = el("div", "set-pane set-pane-fill");

  const memory = settingCard("Performance & Memory Allocation");
  const memoryRow = el("div", "set-row set-row-top");
  const allocated = el("span", "set-chip", `Allocated RAM: ${gb(Number(settingValue("memory_mb")))}`);
  memoryRow.append(el("span", "set-label", "Memory Slider"), allocated);
  const slider = el("input", "set-slider") as HTMLInputElement;
  slider.type = "range";
  slider.min = "2048";
  slider.max = "16384";
  slider.step = "512";
  slider.value = settingValue("memory_mb");
  slider.dataset.setting = "memory_mb";
  slider.setAttribute("aria-label", "Memory allocated to the game");
  const scale = el("div", "set-scale");
  scale.append(el("span", "", gb(2048)), el("span", "", gb(16384)));
  // What the number on the slider means in the command line the game starts with,
  // against the memory this machine actually has.
  const heap = el("p", "set-note set-note-line js-heap-line", "");
  let machineMb: number | null = null;
  const drawHeap = () => {
    const mb = Number(slider.value);
    const total = machineMb ? ` of ${gb(machineMb)} on this machine` : "";
    heap.textContent = `The game starts with -Xmx${mb}M${total} \u00b7 recommended 4.0 GB - 8.0 GB`;
  };
  drawHeap();
  if (inTauri()) {
    void api.systemMemory()
      .then((total) => { machineMb = total ?? null; drawHeap(); })
      .catch(() => {});
  }
  slider.addEventListener("input", () => {
    allocated.textContent = `Allocated RAM: ${gb(Number(slider.value))}`;
    drawHeap();
  });
  interactive(slider, { kind: "chip", label: "Memory allocated to the game" });
  memory.append(memoryRow, slider, scale, heap);

  const argsRow = el("div", "set-field");
  argsRow.append(el("span", "set-label", "Custom JVM Arguments"),
    textField("jvm_args", "-XX:+UseG1GC -XX:+ParallelRefProcEnabled"));
  memory.append(argsRow);

  const runtime = settingCard("Java Runtime & Resolution");
  const javaRow = el("div", "set-field");
  const javaLine = el("div", "set-size");
  const java = el("select", "set-input set-select") as HTMLSelectElement;
  const auto = el("option", "", "Automatic (recommended)") as HTMLOptionElement;
  auto.value = "";
  java.append(auto);
  state.java.forEach((runtimeEntry) => {
    const option = el("option", "", `${runtimeEntry.vendor || "Java"} ${runtimeEntry.major}`) as HTMLOptionElement;
    option.title = runtimeEntry.path;
    option.value = runtimeEntry.path;
    java.append(option);
  });
  java.value = settingValue("java_path");
  java.dataset.setting = "java_path";
  interactive(java, { kind: "chip", label: "Java executable" });
  // Browse...: there is no file dialog plugin in this build, so the field is inline
  // and the path is checked by running it, which is the same check the launcher does.
  const browse = el("button", "ghost set-browse", "Browse...");
  const pathRow = el("div", "set-field set-path-row");
  pathRow.hidden = true;
  const pathInput = el("input", "set-input set-path") as HTMLInputElement;
  pathInput.placeholder = "Path to javaw.exe or java";
  const usePath = el("button", "button", "Use this path");
  const pathNote = el("span", "set-note set-path-note", "");
  pathRow.append(pathInput, usePath, pathNote);
  interactive(browse, {
    kind: "secondary",
    label: "Browse for a Java executable",
    onActivate: () => {
      pathRow.hidden = !pathRow.hidden;
      if (!pathRow.hidden) pathInput.focus();
    },
  });
  interactive(usePath, {
    kind: "secondary",
    label: "Use this path",
    onActivate: () => {
      const chosen = pathInput.value.trim();
      if (!chosen) {
        pathNote.textContent = "Type or paste a path first";
        return;
      }
      pathNote.textContent = "Checking…";
      void api.javaCheck(chosen).then((answer) => {
        pathNote.textContent = answer;
        let option = Array.from(java.options).find((entry) => entry.value === chosen);
        if (!option) {
          option = document.createElement("option");
          option.value = chosen;
          option.textContent = chosen;
          java.append(option);
        }
        java.value = chosen;
        state.settings = { ...state.settings, java_path: chosen };
        if (inTauri()) void api.setSetting("java_path", chosen);
      }).catch((error) => {
        pathNote.textContent = String(error instanceof Error ? error.message : error);
      });
    },
  });
  javaLine.append(java, browse);
  javaRow.append(el("span", "set-label", "Java Executable"), javaLine);
  const runtimeRows = el("div", "set-rows");
  runtimeRows.append(javaRow, pathRow);

  const width = numberField("width");
  const height = numberField("height");
  const resolution = el("div", "set-row");
  const fields = el("div", "set-size");
  fields.append(width, el("span", "set-x", "\u00d7"), height);
  resolution.append(el("span", "set-label", "Game Window Resolution"), fields);
  const full = el("div", "set-row");
  full.append(el("span", "set-label", "Fullscreen on Launch"),
    settingSwitch("fullscreen", "Fullscreen on launch"));
  runtimeRows.append(resolution, full);

  // The runtime this instance will really start with, read off the machine by the
  // launcher itself: the path pinned above while its file is still there, otherwise
  // the runtime the version asks for. Re-detect asks the machine again.
  const detected = el("div", "set-row set-row-top");
  const detectedText = el("div", "set-stack");
  const detectedLabel = el("span", "set-label", "Runtime for this instance");
  const detectedValue = el("span", "set-value", "Reading this machine\u2026");
  const detectedNote = el("span", "set-note set-note-wrap", "");
  detectedText.append(detectedLabel, detectedValue, detectedNote);
  const redetect = el("button", "ghost set-browse", "Re-detect");
  const detect = () => {
    const instance = state.instances[0];
    if (!instance) {
      detectedLabel.textContent = "Runtime for this instance";
      detectedValue.textContent = "No instance yet";
      detectedNote.textContent = "Create an instance and this row reports the runtime it will start with";
      return;
    }
    detectedLabel.textContent = `Runtime for ${instance.name}`;
    detectedValue.textContent = "Reading this machine\u2026";
    detectedNote.textContent = "";
    void api.instanceJava(instance.id).then((answer) => {
      if (!answer || !answer.found) {
        detectedValue.textContent = answer?.required ? `Java ${answer.required} is not on this machine` : "No runtime found";
        detectedNote.textContent = answer?.note ?? "";
        return;
      }
      detectedValue.textContent = `Java ${answer.major} \u00b7 ${answer.version ?? ""}`;
      const where = answer.pinned
        ? "pinned in Settings"
        : answer.source === "downloaded" ? "downloaded by AClient" : "on this machine";
      detectedNote.textContent = `${answer.path} (${where})`;
    }).catch((error) => {
      detectedValue.textContent = "The machine did not answer";
      detectedNote.textContent = String(error instanceof Error ? error.message : error);
    });
  };
  interactive(redetect, {
    kind: "secondary",
    label: "Re-detect the Java runtime",
    onActivate: detect,
  });
  detected.append(detectedText, redetect);
  runtimeRows.append(detected);
  runtime.append(runtimeRows);
  detect();

  const behaviourRows = el("div", "set-rows");
  const behaviour = settingCard("Launcher Behavior");
  const rows: [string, string][] = [
    ["close_on_launch", "Close launcher when game starts"],
    ["tray", "Keep launcher in system tray"],
  ];
  rows.forEach(([key, label]) => {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", label), settingSwitch(key, label));
    behaviourRows.append(row);
  });
  // The other two of his rows are real switches: one posts presence to Discord while
  // the game runs, the other decides whether AClient checks its own releases. Each
  // says what it found underneath, so the row never claims more than it did.
  const discordRow = el("div", "set-row");
  discordRow.append(el("span", "set-label", "Enable Discord Rich Presence"),
    settingSwitch("discord_rpc", "Enable Discord Rich Presence"));
  const discordNote = el("p", "set-note set-note-line js-discord-note", "");
  const updateRow = el("div", "set-row");
  updateRow.append(el("span", "set-label", "Automatic client updates"),
    settingSwitch("auto_update", "Automatic client updates"));
  const updateNote = el("p", "set-note set-note-line js-update-note", "");
  // Two more switches, each with a job in the launch path: the log of the previous
  // launch is copied into the instance's logs folder instead of being overwritten,
  // and the launcher comes back by itself when the game closes.
  const logRow = el("div", "set-row");
  logRow.append(el("span", "set-label", "Keep a copy of the game log"),
    settingSwitch("keep_log", "Keep a copy of the game log"));
  const reopenRow = el("div", "set-row");
  reopenRow.append(el("span", "set-label", "Bring the launcher back when the game closes"),
    settingSwitch("reopen_on_exit", "Bring the launcher back when the game closes"));
  behaviourRows.append(discordRow, discordNote, updateRow, updateNote, logRow, reopenRow);
  behaviour.append(behaviourRows);

  const pair = el("div", "set-pair");
  pair.append(runtime, behaviour);
  pane.append(memory, pair);
  return pane;
}

function settingsJava(): HTMLElement {
  const pane = el("div", "set-pane");
  const card = settingCard("Detected Java Runtimes");
  if (state.java.length) {
    state.java.forEach((runtimeEntry) => {
      const row = el("div", "set-row set-row-tall");
      const text = el("div", "set-stack");
      text.append(
        el("span", "set-value", `${runtimeEntry.vendor || "Java"} ${runtimeEntry.major}`),
        el("span", "set-note", runtimeEntry.path),
      );
      row.append(text);
      card.append(row);
    });
  } else {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", "Nothing found on this machine"),
      el("span", "set-note", "AClient downloads the runtime a version needs when it launches"));
    card.append(row);
  }
  const rescan = el("button", "button", "Rescan");
  interactive(rescan, {
    kind: "secondary",
    label: "Rescan for Java runtimes",
    onActivate: () => {
      void api.java().then((list) => {
        state.java = list ?? [];
        render();
      });
    },
  });
  const actions = el("div", "set-actions-inline");
  actions.append(rescan);
  card.append(actions);

  const chosen = settingCard("Runtime To Use");
  const select = el("select", "set-input set-select") as HTMLSelectElement;
  const auto = el("option", "", "Automatic - the runtime AClient picks") as HTMLOptionElement;
  auto.value = "";
  select.append(auto);
  state.java.forEach((runtimeEntry) => {
    const option = el("option", "", `${runtimeEntry.vendor || "Java"} ${runtimeEntry.major}`) as HTMLOptionElement;
    option.value = runtimeEntry.path;
    select.append(option);
  });
  select.value = settingValue("java_path");
  select.dataset.setting = "java_path";
  interactive(select, { kind: "chip", label: "Runtime to use" });
  chosen.append(select,
    el("p", "set-hint", "Automatic picks the runtime each version asks for and downloads it when the machine has none."));
  pane.append(card, chosen);
  return pane;
}

function settingsVideo(): HTMLElement {
  const pane = el("div", "set-pane");
  const card = settingCard("Resolution & Video");
  const width = numberField("width");
  const height = numberField("height");
  const size = el("div", "set-row set-row-top");
  const fields = el("div", "set-size");
  fields.append(width, el("span", "set-x", "\u00d7"), height);
  size.append(el("span", "set-label", "Game Window Resolution"), fields);
  card.append(size);

  const presets = el("div", "set-presets");
  [["1280", "720"], ["1600", "900"], ["1920", "1080"], ["2560", "1440"]].forEach(([w, h]) => {
    const chip = el("button", "filter-chip", `${w} \u00d7 ${h}`);
    interactive(chip, {
      kind: "chip",
      label: `${w} by ${h}`,
      onActivate: () => {
        width.value = w;
        height.value = h;
        presets.querySelectorAll(".filter-chip").forEach((node) => node.classList.remove("active"));
        chip.classList.add("active");
      },
    });
    presets.append(chip);
  });
  card.append(presets);

  const full = el("div", "set-row");
  full.append(el("span", "set-label", "Fullscreen on Launch"), settingSwitch("fullscreen", "Fullscreen on launch"));
  card.append(full,
    el("p", "set-hint", "The game's own video settings win once you change them in game; these are the size it opens at."));
  pane.append(card);
  return pane;
}

function settingsAccounts(): HTMLElement {
  const pane = el("div", "set-pane");
  const card = settingCard("Accounts");
  const row = el("div", "set-row set-row-tall");
  const who = el("div", "set-stack");
  who.append(
    el("span", "set-value", state.account.name),
    el("span", "set-note", state.account.kind === "microsoft" ? "Microsoft account" : "Offline account"),
  );
  row.append(who, accountChip());
  card.append(row);

  const skin = settingCard("Skin");
  const skinRow = el("div", "set-row");
  skinRow.append(el("span", "set-label", state.skin ? "Your own PNG, used on the figure" : "No PNG chosen yet"),
    skinPicker());
  skin.append(skinRow);
  pane.append(card, skin);
  return pane;
}

function settings(): HTMLElement {
  const main = el("main", "page page-settings");
  const head = el("div", "page-head set-head");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Client Settings"),
    el("p", "page-sub", "Configure client preferences, game optimization, and performance"));
  head.append(titles);

  const tabs = el("div", "set-tabs");
  const body = el("div", "set-body");
  const panes: [string, () => HTMLElement][] = [
    ["General", settingsGeneral],
    ["Performance & RAM", settingsPerformance],
    ["Java Runtime", settingsJava],
    ["Resolution & Video", settingsVideo],
    ["Accounts", settingsAccounts],
  ];
  const buttons: HTMLButtonElement[] = [];
  panes.forEach(([label, build], index) => {
    const tab = el("button", "set-tab" + (index === 1 ? " active" : ""), label) as HTMLButtonElement;
    const pane = build();
    pane.hidden = index !== 1;
    tab.addEventListener("click", () => {
      buttons.forEach((other) => other.classList.remove("active"));
      tab.classList.add("active");
      body.querySelectorAll<HTMLElement>(".set-pane").forEach((node) => { node.hidden = true; });
      pane.hidden = false;
      screenChange(1);
    });
    interactive(tab, { kind: "chip", label });
    buttons.push(tab);
    tabs.append(tab);
    body.append(pane);
  });

  // One save for the whole screen: every control carries the key it writes, so a new
  // setting is added to the form, not to a list of things to remember to save.
  const status = el("span", "set-status", "");
  const reset = el("button", "ghost set-reset", "Reset Defaults");
  const save = el("button", "set-save", "Save Changes");
  const actions = el("div", "set-actions");
  actions.append(status, reset, save);

  const collect = (): Record<string, string> => {
    const values: Record<string, string> = {};
    main.querySelectorAll<HTMLElement>("[data-setting]").forEach((node) => {
      const key = node.dataset.setting!;
      if (node.classList.contains("set-toggle")) {
        values[key] = node.classList.contains("on") ? "1" : "0";
      } else {
        values[key] = (node as HTMLInputElement).value;
      }
    });
    return values;
  };

  const write = async (values: Record<string, string>, done: string) => {
    if (inTauri()) {
      try {
        for (const [key, value] of Object.entries(values)) await api.setSetting(key, value);
      } catch (error) {
        status.textContent = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
        status.classList.add("bad");
        return;
      }
    } else {
      try { localStorage.setItem("aclient.settings", JSON.stringify({ ...state.settings, ...values })); } catch { /* private mode */ }
    }
    state.settings = { ...state.settings, ...values };
    status.textContent = done;
    status.classList.remove("bad");
    syncServices();
  };

  // What the two service switches did, said plainly under each row.
  const syncServices = () => {
    const discord = main.querySelector<HTMLElement>('[data-setting="discord_rpc"]');
    const discordNote = main.querySelector<HTMLElement>(".js-discord-note");
    const update = main.querySelector<HTMLElement>('[data-setting="auto_update"]');
    const updateNote = main.querySelector<HTMLElement>(".js-update-note");
    const on = (node: HTMLElement | null) => node?.classList.contains("on") ?? false;

    if (discordNote) {
      if (on(discord) && !inTauri()) {
        discordNote.textContent = "Runs in the app: it posts presence while the game runs";
      } else if (on(discord)) {
        discordNote.textContent = "Connecting to Discord\u2026";
        api.presenceSet("AClient", "In the launcher")
          .then(() => { discordNote.textContent = "Connected. The game's instance and version show while it runs."; })
          .catch((error) => {
            discordNote.textContent = String(error instanceof Error ? error.message : error);
          });
      } else {
        discordNote.textContent = "";
        void api.presenceClear().catch(() => undefined);
      }
    }

    const tray = main.querySelector<HTMLElement>('[data-setting="tray"]');
    if (tray && inTauri()) {
      void api.traySet(on(tray)).catch((error) => {
        if (discordNote) discordNote.textContent = String(error instanceof Error ? error.message : error);
      });
    }

    if (updateNote) {
      if (on(update) && !inTauri()) {
        updateNote.textContent = "Runs in the app: it checks GitHub for an AClient release on start";
      } else if (on(update)) {
        updateNote.textContent = "Checking GitHub for an AClient release\u2026";
        api.updateCheck().then((release) => {
          if (release) {
            updateNote.textContent = `${release.version} is available`;
            if (release.url) {
              const open = el("button", "ghost set-open", "Open release");
              interactive(open, {
                kind: "secondary",
                label: "Open the release page",
                onActivate: () => {
                  if (inTauri()) void import("@tauri-apps/plugin-opener").then((mod) => mod.openUrl(release.url));
                },
              });
              updateNote.append(" ", open);
            }
          } else {
            updateNote.textContent = "Up to date \u00b7 AClient has published no releases yet";
          }
        }).catch((error) => {
          updateNote.textContent = String(error instanceof Error ? error.message : error);
        });
      } else {
        updateNote.textContent = "";
      }
    }
  };

  interactive(save, {
    kind: "primary",
    label: "Save changes",
    onActivate: () => { void write(collect(), "Saved"); },
  });
  interactive(reset, {
    kind: "secondary",
    label: "Reset to defaults",
    onActivate: () => {
      main.querySelectorAll<HTMLElement>("[data-setting]").forEach((node) => {
        const key = node.dataset.setting!;
        const value = SETTING_DEFAULTS[key] ?? "";
        if (node.classList.contains("set-toggle")) {
          node.classList.toggle("on", value === "1");
          node.setAttribute("aria-checked", value === "1" ? "true" : "false");
        } else {
          (node as HTMLInputElement).value = value;
          if (node.classList.contains("set-slider")) {
            const chip = main.querySelector<HTMLElement>(".set-chip");
            if (chip) chip.textContent = `Allocated RAM: ${gb(Number(value))}`;
          }
        }
      });
      void write({ ...SETTING_DEFAULTS }, "Defaults restored");
    },
  });

  main.append(head, tabs, body, actions);
  rovingGroup(tabs);
  requestAnimationFrame(syncServices);
  return main;
}

// --------------------------------------------------------------- profile

/// A moment as a person would say it: "Today 14:20", "Dec 23 09:14".
function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return `Today ${time}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/// The account screen, in OneClient's language: a title, one line of explanation, and
/// two choices side by side - an offline name, or a Microsoft sign-in that hands him a
/// code to paste. Their setup asks the same two things; ours says what each one gives.
function accountPanel(): HTMLElement {
  const wrap = el("section", "acct");
  const head = el("div", "acct-head");
  head.append(
    el("h2", "acct-title", "Account"),
    el("p", "acct-sub", "AClient launches Minecraft with one of these. Offline works now; a Microsoft account brings your own skin and the servers that ask for a verified account."),
  );
  wrap.append(head);

  const row = el("div", "acct-row");
  const status = el("p", "acct-status", "");

  // --- offline -------------------------------------------------------------------
  const offline = el("div", "acct-card");
  offline.append(
    el("div", "acct-kind", "Offline account"),
    el("p", "acct-copy", "A name and the UUID Minecraft derives from it. No sign-in, works on every version."),
  );
  const field = el("input", "acct-input") as HTMLInputElement;
  field.placeholder = "Enter your name";
  field.value = state.account.kind === "offline" ? state.account.name : "";
  field.setAttribute("aria-label", "Enter your name");
  const offlineGo = el("button", "acct-go", "Use this name");
  interactive(offlineGo, {
    kind: "primary",
    label: "Use this name",
    onActivate: () => {
      const name = field.value.trim();
      if (!name) { field.focus(); return; }
      if (!inTauri()) { state.account = { ...state.account, name, kind: "offline" }; render(); return; }
      api.offlineAccount(name).then((who) => {
        if (who) state.account = { name: who.name, kind: who.kind as "offline" | "microsoft" };
        render();
      }).catch((error) => { status.textContent = String(error instanceof Error ? error.message : error); });
    },
  });
  offline.append(field, offlineGo);

  // --- Microsoft -----------------------------------------------------------------
  const ms = el("div", "acct-card");
  ms.append(
    el("div", "acct-kind", "Microsoft account"),
    el("p", "acct-copy", "Microsoft gives you a short code. Paste it on their page, approve, and AClient finishes the sign-in on its own."),
  );
  const msState = el("div", "acct-input acct-static",
    state.account.kind === "microsoft" ? state.account.name : "Not signed in");
  const msGo = el("button", "acct-go acct-ghost", "Get a sign-in code");
  ms.append(msState, msGo, status);

  // The code panel stays hidden until Microsoft hands over a code. Then it shows the
  // code large, a copy button and the address to paste it on, which is what he asked for.
  const codePanel = el("div", "acct-code");
  codePanel.hidden = true;
  const codeText = el("div", "acct-code-text", "");
  const copy = el("button", "acct-copy-btn", "Copy code");
  const link = el("a", "acct-link", "") as HTMLAnchorElement;
  link.target = "_blank";
  link.rel = "noreferrer";
  codePanel.append(codeText, copy, link);
  ms.append(codePanel);

  interactive(msGo, {
    kind: "secondary",
    label: "Get a sign-in code",
    onActivate: () => {
      status.textContent = "Asking Microsoft for a code…";
      api.microsoftBegin().then((code) => {
        if (!code) throw new Error("Microsoft did not answer.");
        codeText.textContent = code.user_code;
        link.href = code.verification_uri;
        link.textContent = code.verification_uri;
        codePanel.hidden = false;
        status.textContent = `Code valid for ${Math.round(code.expires_in / 60)} minutes. Paste it on Microsoft's page and leave this window open.`;
        interactive(copy, {
          kind: "secondary",
          label: "Copy code",
          onActivate: () => {
            void navigator.clipboard?.writeText(code.user_code);
            copy.textContent = "Copied";
            window.setTimeout(() => { copy.textContent = "Copy code"; }, 1600);
          },
        });
      }).catch((error) => {
        status.textContent = String(error instanceof Error ? error.message : error);
      });
    },
  });

  row.append(offline, ms);
  wrap.append(row);
  return wrap;
}

function profile(): HTMLElement {
  // He drew no Profile screen, so this one is composed from the tokens of the screens
  // he did draw: the same cards, section titles, labels and values as Settings, and
  // nothing here that the launcher cannot actually do.
  const main = el("main", "page page-profile");
  const head = el("div", "page-head set-head");
  const titles = el("div", "page-titles");
  titles.append(el("h1", "page-title", "Profile"),
    el("p", "page-sub", "The account AClient launches with, and what it is wearing"));
  head.append(titles);

  const account = accountPanel();

  const skin = settingCard("Skin");
  const skinRow = el("div", "set-row");
  skinRow.append(el("span", "set-label", state.skin ? "Your own PNG, worn by the figure" : "No PNG chosen yet"),
    skinPicker());
  skin.append(skinRow);

  const instances = settingCard("Instances");
  if (state.instances.length) {
    state.instances.slice(0, 3).forEach((instance) => {
      const row = el("div", "set-row");
      row.append(el("span", "set-value", instance.name),
        el("span", "set-note", `${instance.version} \u00b7 ${instance.loader || "vanilla"}`));
      instances.append(row);
    });
    if (state.instances.length > 3) {
      instances.append(countLine(3, state.instances.length, "instances", "Home lists them all"));
    }
  } else {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", "No instance yet"), el("span", "set-note", "Create one from Home"));
    instances.append(row);
  }

  // The old "Microsoft sign-in / Dormant in this build" card is gone: the account panel
  // at the top of this screen now carries both ways in, so a second card saying a
  // feature is missing would be a duplicate of a state that is already visible.

  // Playtime, the last launches and the newest backups all come from records the
  // launcher wrote itself: no estimate, no filler.
  const playtime = settingCard("Playtime");
  const hours = state.playtime.seconds / 3600;
  const total = state.playtime.seconds > 0
    ? (hours >= 1 ? `${hours.toFixed(1)} hours` : `${Math.round(state.playtime.seconds / 60)} minutes`)
    : "No time recorded yet";
  const played = el("div", "set-row");
  played.append(el("span", "set-label", "Total played"), el("span", "set-value", total));
  const sessions = el("div", "set-row");
  sessions.append(el("span", "set-label", "Sessions"),
    el("span", "set-value", state.playtime.sessions ? String(state.playtime.sessions) : "None yet"));
  const longest = el("div", "set-row");
  longest.append(el("span", "set-label", "Longest session"),
    el("span", "set-value", state.playtime.longest > 0
      ? `${Math.round(state.playtime.longest / 60)} minutes`
      : "None yet"));
  playtime.append(played, sessions, longest);

  const recentCard = settingCard("Recent activity");
  if (state.recent.length) {
    state.recent.slice(0, 3).forEach((entry) => {
      const row = el("div", "set-row set-row-tall");
      const text = el("div", "set-stack");
      text.append(
        el("span", "set-value", entry.instance),
        el("span", "set-note", `${entry.version} \u00b7 ${entry.loader || "vanilla"} \u00b7 ${when(entry.started_at)}`),
      );
      row.append(text);
      recentCard.append(row);
    });
    if (state.recent.length > 3) {
      recentCard.append(countLine(3, state.recent.length, "launches", ""));
    }
  } else {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", "No launches recorded yet"),
      el("span", "set-note", "Play records the first one"));
    recentCard.append(row);
  }

  const backups = settingCard("World backups");
  if (state.backups.length) {
    state.backups.slice(0, 3).forEach((backup) => {
      const row = el("div", "set-row");
      row.append(el("span", "set-value", backup.world),
        el("span", "set-note", `${when(backup.created)} \u00b7 ${sizeOf(backup.bytes)}`));
      backups.append(row);
    });
    if (state.backups.length > 3) {
      backups.append(countLine(3, state.backups.length, "backups", ""));
    }
  } else {
    const row = el("div", "set-row");
    row.append(el("span", "set-label", "None yet"),
      el("span", "set-note", "AClient copies the world before every launch"));
    backups.append(row);
  }

  // A card that only says "none yet" is a placeholder, not information. On a fresh
  // install the four empty ones collapse into a single line that says when they fill.
  const empty = state.playtime.seconds === 0
    && state.recent.length === 0
    && state.backups.length === 0
    && state.instances.length === 0;
  const activity = settingCard("Your activity");
  activity.append(el("p", "set-hint",
    "Playtime, backups, launches and instances appear here once you have played once. Nothing has been recorded yet."));

  const grid = el("div", "profile-grid");
  grid.append(account, skin);
  if (empty) grid.append(activity);
  else grid.append(playtime, backups, recentCard, instances);

  main.append(head, grid);
  return main;
}

// ---------------------------------------------------------------- shell

function skinPicker(): HTMLElement {
  // The rail no longer carries the player: his rail has the figure and the friends
  // list, and the figure was taken out. The skin control lives where his window puts
  // account detail - the Profile screen - and sets the same PNG.
  const character = el("div", "character");

  const picker = el("input", "skin-input") as HTMLInputElement;
  picker.type = "file";
  picker.accept = "image/png";
  picker.addEventListener("change", () => {
    const file = picker.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.skin = String(reader.result);
      try { localStorage.setItem("aclient.skin", state.skin); } catch { /* private mode */ }
      render();
    };
    reader.readAsDataURL(file);
  });
  const choose = el("button", "ghost character-action", state.skin ? "Change skin" : "Choose a skin");
  interactive(choose, { kind: "chip", label: "Choose a skin", onActivate: () => picker.click() });
  character.append(picker, choose);
  return character;
}

/// The rail's instance block: the ones he launched most recently, each with the
/// version and loader it really has and a button that starts that one. A launcher
/// with no history yet shows the newest instance instead and says nothing about the
/// history, because an empty list is not information he asked for.
function recentInstances(): HTMLElement {
  const block = el("div", "rail-block");
  const head = el("div", "rail-head");
  head.append(el("span", "rail-title", "Recent instances"));
  block.append(head);

  const note = el("div", "rail-note");
  const started = [...state.instances]
    .filter((instance) => instance.last_played)
    .sort((a, b) => String(b.last_played).localeCompare(String(a.last_played)))
    .slice(0, 3);
  const shown = started.length > 0 ? started : state.instances.slice(0, 1);

  if (shown.length === 0) {
    block.append(el("div", "rail-empty", "No instance yet. Create one from the Play button."));
    return block;
  }

  shown.forEach((instance) => {
    const row = el("div", "rail-row");
    const text = el("div", "rail-row-text");
    text.append(
      el("div", "rail-row-name", instance.name),
      el("div", "rail-row-meta", `${instance.version} · ${instance.loader || "vanilla"}`),
    );
    const play = el("button", "rail-play", "");
    play.innerHTML = `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M3 2l7 4-7 4z" fill="currentColor"/></svg>`;
    play.title = `Play ${instance.name}`;
    play.setAttribute("aria-label", `Play ${instance.name}`);
    interactive(play, {
      kind: "primary",
      label: `Play ${instance.name}`,
      onActivate: () => {
        void (async () => {
          play.classList.add("busy");
          note.textContent = `Starting ${instance.name}…`;
          try {
            const result = await api.launch(instance.id);
            play.classList.remove("busy");
            note.textContent = `${instance.name} is running (pid ${result.pid}).`;
          } catch (error) {
            play.classList.remove("busy");
            note.textContent = error instanceof Error ? error.message : String(error);
          }
        })();
      },
    });
    row.append(text, play);
    interactive(row, { kind: "card", label: `${instance.name}, ${instance.version}, ${instance.loader || "vanilla"}` });
    block.append(row);
  });

  block.append(note);
  return block;
}

/// The rail's last block, the one that always has something real in it: the mods that
/// have a newer version on Modrinth, and when there are none, what Modrinth itself is
/// showing as the most followed mods right now. No pick of ours, no filler.
function railUpdates(): HTMLElement {
  // Not a fill block: with one row in it, filling the rail pinned that row to the
  // bottom of an empty box. The block is the height of what it holds.
  const block = el("div", "rail-block");
  const head = el("div", "rail-head");
  const title = el("span", "rail-title", "Mod updates");
  head.append(title);
  const rows = el("div", "rail-rows");
  block.append(head, rows);

  const row = (name: string, note: string, action?: () => void, label?: string, icon?: string) => {
    const line = el("div", "rail-row rail-row-tall");
    if (icon) {
      const art = el("img", "rail-row-icon") as HTMLImageElement;
      art.src = icon;
      art.alt = "";
      art.loading = "lazy";
      line.append(art);
    }
    const text = el("div", "rail-row-text");
    text.append(el("div", "rail-row-name", name), el("div", "rail-row-meta", note));
    line.append(text);
    if (action) {
      const button = el("button", "rail-action", label ?? "Update");
      interactive(button, {
        kind: "secondary",
        label: `${label ?? "Update"} ${name}`,
        onActivate: action,
      });
      line.append(button);
    }
    return line;
  };

  void (async () => {
    const updates = await api.modUpdates();
    if (updates && updates.length > 0) {
      title.textContent = "Mod updates";
      updates.slice(0, 4).forEach((update) => {
        rows.append(row(update.name, `${update.instance} · ${update.latest}`, () => {
          void (async () => {
            try {
              const file = await api.installMod(update.instance_id, update.project_id);
              rows.replaceChildren(row(update.name, `Updated · ${file}`));
            } catch (error) {
              rows.prepend(row(update.name, error instanceof Error ? error.message : String(error)));
            }
          })();
        }));
      });
      return;
    }
    // Nothing to update, so the block shows what Modrinth is showing, and says so.
    title.textContent = "Latest from Modrinth";
    const data = await modrinth(
      `https://api.modrinth.com/v2/search?limit=5&index=follows&facets=${encodeURIComponent(JSON.stringify([["project_type:mod"]]))}`,
    );
    const hits = (data?.hits ?? []) as { title: string; description?: string; icon_url?: string }[];
    if (hits.length === 0) {
      rows.append(row("Modrinth could not be reached", "The list comes from Modrinth when the launcher opens."));
      return;
    }
    hits.forEach((hit) => {
      rows.append(row(hit.title, (hit.description || "").replace(/\s+/g, " ").trim(), undefined, undefined, hit.icon_url));
    });
  })();

  return block;
}

/// The rail's last block when there is one: the Java runtimes this machine actually
/// has, which is what decides whether a version can start. No runtimes, no block.
function javaBlock(): HTMLElement | null {
  if (state.java.length === 0) return null;
  const block = el("div", "rail-block");
  const head = el("div", "rail-head");
  head.append(el("span", "rail-title", "Java on this machine"),
    el("span", "rail-count", String(state.java.length)));
  const rows = el("div", "rail-rows");
  state.java.slice(0, 4).forEach((runtime) => {
    const row = el("div", "rail-row");
    const text = el("div", "rail-row-text");
    text.append(
      el("div", "rail-row-name", `Java ${runtime.major}`),
      el("div", "rail-row-meta", runtime.vendor || runtime.path),
    );
    row.append(text);
    rows.append(row);
  });
  block.append(head, rows);
  return block;
}

function railPanel(): HTMLElement {
  // Every one of his screens carries the same rail down the right of the stage, so
  // every screen here does too.
  const panel = el("aside", "panel");
  panel.append(recentInstances());

  // No friends block: there is no friend list behind it, and a rail block that says a
  // feature is missing is a defect, not an empty state. The rail carries what is real.
  panel.append(railUpdates());
  const java = javaBlock();
  if (java) panel.append(java);
  return panel;
}

function mainFor(screen: Screen): HTMLElement {
  if (screen === "Home") return home();
  if (screen === "Versions") return versions();
  if (screen === "Mods") return mods();
  if (screen === "Servers") return servers();
  if (screen === "Downloads") return downloads();
  if (screen === "Settings") return settings();
  return profile();
}

// The window controls his mockup draws along the top of the app. They are the real
// window's own buttons, not a picture of them.
function titleBar(): HTMLElement {
  const bar = el("div", "titlebar");
  bar.setAttribute("data-tauri-drag-region", "true");
  const controls = el("div", "win-controls");
  // His mockup draws four: minimise, maximise, restore, close. Windows keeps them on the
  // right in every language, so they are always the last thing in the bar.
  const buttons: [string, string, string][] = [
    ["minimise", "M2 6h8", ""],
    ["maximise", "", "box"],
    ["restore", "", "restore"],
    ["close", "M3 3l6 6M9 3l-6 6", ""],
  ];
  buttons.forEach(([name, path, shape]) => {
    const button = el("button", "win-button win-" + name);
    button.setAttribute("aria-label", name);
    button.innerHTML = shape === "box"
      ? `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="2.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`
      : shape === "restore"
        ? `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="4" y="1.5" width="6.5" height="6.5" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="1.5" y="4" width="6.5" height="6.5" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`
        : `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`;
    button.addEventListener("click", () => {
      if (!inTauri()) return;
      const window_ = getCurrentWindow();
      if (name === "minimise") void window_.minimize();
      if (name === "maximise") void window_.maximize();
      if (name === "restore") void window_.unmaximize();
      if (name === "close") void window_.close();
    });
    controls.appendChild(button);
  });
  bar.append(controls);
  return bar;
}

function render() {
  const app = document.getElementById("app")!;
  app.innerHTML = "";
  const shell = el("div", "shell");
  shell.append(titleBar());
  const body = el("div", "shell-body");
  body.append(sidebar());
  // His stage is one framed panel: the screen on the left, the rail down the right,
  // a hairline between them and a margin all the way round.
  const stage = el("div", "stage");
  const main = mainFor(state.screen);
  // Settings and Profile are measured at 1280x720 like every other screen, so they
  // scale with the window instead of leaving a hole at the bottom of a tall one.
  if (state.screen === "Settings" || state.screen === "Profile") {
    main.style.zoom = String(pageScale());
  }
  main.appendChild(accountChip());
  stage.append(main, railPanel());
  body.append(stage);
  shell.append(body);
  app.appendChild(shell);
}

// The hash picks the screen so each one can be opened, photographed and linked
// directly: #Mods, #Servers, #Downloads, #Settings, #Profile.
function screenFromHash(): Screen {
  // A hash may carry a view after the screen - #Mods/installed - so a screen that
  // holds two different lists can be opened on either one of them.
  const [name] = decodeURIComponent(location.hash.replace(/^#/, "")).split("/");
  const match = NAV.find(([label]) => label.toLowerCase() === name.toLowerCase());
  return match ? match[0] : "Home";
}

state.screen = screenFromHash();
// The Mods grid is sized to the window, so it is re-fitted when the window changes.
/// One factor from the smaller of width and height: the page grows with the window
/// rather than the window growing a hole in it.
function pageScale(): number {
  // Below the design size the page scales down with the window, so a small window
  // keeps the layout instead of squeezing the same cards into less room.
  return Math.min(1.6, Math.max(0.72, Math.min(window.innerWidth / 1280, window.innerHeight / 720)));
}

window.addEventListener("resize", () => {
  const page = document.querySelector<HTMLElement>(".page-settings, .page-profile");
  if (page) page.style.zoom = String(pageScale());
  const mods = document.querySelector<HTMLElement>(".mod-grid");
  if (mods) fitRowsOnResize(mods, 9, 112, ".mod-card");
});
window.addEventListener("hashchange", () => {
  const next = screenFromHash();
  if (next !== state.screen) {
    const started = performance.now();
    state.screen = next;
    render();
    screenChange(1);
    note(`screen ${next}`, performance.now() - started);
  }
});

const bootStart = performance.now();
load()
  .then(() => {
    render();
    note("first paint", performance.now() - bootStart);
    // What the app costs while it is sitting still: this is the figure that makes a
    // launcher feel heavy without anything obviously happening.
    watchFrames("home idle", 3);
  })
  .catch(render);

// Diagnostic the Windows workflow runs to prove the packaged front end can reach the
// Rust side: it calls the real commands in order and writes what each one returned
// into the Home status line, which the runner photographs. It never runs on its own.
(window as unknown as { __aclientSelftest: () => Promise<string> }).__aclientSelftest = async () => {
  const steps: string[] = [];
  // The readout only exists while the self test is running: it is not part of the
  // player's status line and never appears in an ordinary launch.
  document.body.classList.add("selftest");
  const say = (text: string) => {
    steps.push(text);
    const line = document.querySelector(".stage-status");
    if (line) line.innerHTML = `<i class="dot"></i> ${steps.join(" \u00b7 ")}`;
  };
  say(`tauri ${inTauri() ? "on" : "off"}`);
  const versions = await api.versions();
  say(`${versions?.versions.length ?? 0} versions`);
  const java = await api.java();
  say(`${java?.length ?? 0} java`);
  try {
    const id = await api.createInstance("Self test", state.selectedVersion || "1.21.1", "fabric");
    say(`created ${id.slice(0, 8)}`);
    const list = await api.instances();
    say(`${list?.length ?? 0} instances`);
    const crash = await api.crashLatest(list?.[0]?.id ?? "");
    say(crash ? `crash: ${crash.summary}` : "no crash report");
    const backups = await api.backups(list?.[0]?.id ?? "");
    say(`${backups?.length ?? 0} backups`);
    const check = await api.serverCheck("play.cubecraft.net", state.selectedVersion);
    say(`server ${check.online ? "up" : "down"}: ${check.message}`);
    // The mods switch is real too: install a Modrinth project into the instance this
    // test just made and name the file that landed in its mods folder.
    try {
      const file = await api.installMod(id, "P7dR8mSH");
      say(`mod ${file}`);
    } catch (error) {
      say(`mod refused: ${error instanceof Error ? error.message : String(error)}`);
    }
  } catch (error) {
    say(`create refused: ${error instanceof Error ? error.message : String(error)}`);
  }
  return steps.join(" | ");
};

// CI photographs the account screen with a named offline account, so the picture is of
// the app holding that name rather than of a field someone typed into.
(window as unknown as { __aclientSetAccount: (name: string) => Promise<string> }).__aclientSetAccount = async (name: string) => {
  try {
    const who = await api.offlineAccount(name);
    if (who) {
      state.account = { name: who.name, kind: who.kind as "offline" | "microsoft" };
      render();
    }
    return who ? who.name : "refused";
  } catch (error) {
    return `failed: ${error instanceof Error ? error.message : String(error)}`;
  }
};

// CI photographs focus mode's screen: it opens the prompt the way PLAY opens it, with
// the machine's real process list behind it.
(window as unknown as { __aclientFocusPrompt: () => Promise<string> }).__aclientFocusPrompt = async () => {
  state.settings.focus_mode = "1";
  const picked = await focusPrompt();
  return picked === null ? "cancelled" : `${picked.length} picked`;
};

// CI also proves the launch itself from the installed app: an offline account, an
// instance, a real launch, and then the game's own log read back. Every line it
// writes is something the launcher was told, not something it assumes.
(window as unknown as { __aclientLaunchTest: () => Promise<string> }).__aclientLaunchTest = async () => {
  document.body.classList.add("selftest");
  const steps: string[] = [];
  const say = (text: string) => {
    steps.push(text);
    const line = document.querySelector(".stage-status");
    if (line) line.innerHTML = `<i class="dot"></i> ${steps.join(" \u00b7 ")}`;
  };
  try {
    const wanted = (window as unknown as { __aclientAccount?: string }).__aclientAccount ?? "Player";
    const account = await api.offlineAccount(wanted);
    say(`account ${account?.name ?? "refused"}`);
    // A run that photographs the companion mod asks for the version that mod is built
    // for; everything else proves the newest release.
    const asked = (window as unknown as { __aclientLaunchVersion?: string }).__aclientLaunchVersion ?? "";
    const version = asked || state.selectedVersion || "1.21.1";
    // The launch test can be pointed at a loader, so each loader is proved by the
    // game's own log rather than by the launcher saying it works.
    const loader = (window as unknown as { __aclientLaunchLoader?: string }).__aclientLaunchLoader ?? "fabric";
    say(`version ${version}`);
    // The instance this test made last time is reused. Creating a new one on every run
    // put the game in a folder nothing had prepared, which is how the companion mod
    // ended up in one instance while the game ran in another.
    const name = `Launch test ${loader} ${version}`;
    const existing = state.instances.find((instance) => instance.name === name);
    const id = existing ? existing.id : await api.createInstance(name, version, loader);
    say(existing ? `instance ${id.slice(0, 8)} reused` : `instance ${id.slice(0, 8)} created`);
    const result = await api.launch(id);
    say(`pid ${result.pid}`);
    say(`${result.assets_downloaded} assets`);
    // The game writes its log as it starts; read it back and keep the lines that
    // show how far it got.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        const log = await api.log(id, 40);
        const lines = log.split("\n").map((line) => line.trim()).filter(Boolean);
        // The interesting line is the one that names the failure, not the last one.
        const failure = lines.find((line) => /Exception|Error|error:|Failed|fatal/i.test(line));
        const shown = failure ?? lines[lines.length - 1] ?? "";
        say(`log: ${shown.slice(0, 150)}`);
        break;
      } catch {
        say(`log ${attempt + 1}: not written yet`);
      }
    }
  } catch (error) {
    say(`failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return steps.join(" | ");
};
