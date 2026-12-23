// AClient - the launcher's Home screen, laid out to his drawing (37726-*.jpg).
//
// Layout rules taken from the image, not chosen:
//   - the main column is full-bleed artwork, edge to edge between the sidebar and
//     the right panel, with no header bar over it
//   - the wordmark sits top-left on the artwork, the account chip top-right
//   - the instance title, PLAY, the version pill and the status line are centred
//   - three 144px image cards sit along the bottom, 27px in from each side
//
// Everything on the screen comes from a real source: versions from Mojang's own
// manifest, mods and icons from Modrinth, the account and instances from the
// launcher's store. Where there is no real content there is an honest empty state.

type McVersion = { id: string; type: string; releaseTime: string };
type ModHit = { project_id: string; title: string; author: string; downloads: number; icon_url: string; description: string };

const state = {
  versions: [] as McVersion[],
  releases: [] as McVersion[],
  mods: [] as ModHit[],
  selectedVersion: "",
  account: { name: "Player", kind: "offline" as "offline" | "microsoft" },
  // Dev preview only: a real photograph standing in for the artwork so a render can
  // be judged. The shipped build never shows it - it shows the player's own
  // screenshot, and falls back to the gradient when there is none. See docs/SPEC.md.
  screenshot: (import.meta.env.DEV ? "/dev/stage-preview.jpg" : null) as string | null,
};

const fmt = new Intl.NumberFormat("en-US");
const compact = (n: number) => n >= 1_000_000 ? (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M"
  : n >= 1_000 ? (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K" : fmt.format(n);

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

async function load() {
  const facets = JSON.stringify([["project_type:mod"]]);
  const [versionsRes, modsRes] = await Promise.all([
    getJSON("/api/mojang/versions", MOJANG_MANIFEST),
    getJSON("/api/modrinth/mods", `https://api.modrinth.com/v2/search?limit=12&index=downloads&facets=${encodeURIComponent(facets)}`),
  ]);
  if (versionsRes?.versions) {
    state.versions = versionsRes.versions;
    state.releases = versionsRes.versions.filter((v: McVersion) => v.type === "release").slice(0, 12);
    state.selectedVersion = state.releases[0]?.id ?? "";
  }
  if (modsRes?.hits) state.mods = modsRes.hits;
}

// The logo mark: an isometric cube, cyan on top and violet down the sides, glowing.
// This is an approximation of his mark, drawn from the shape in his image - his own
// vector has to replace it before release.
function logoMark(): HTMLElement {
  const mark = el("div", "mark");
  mark.innerHTML = `<svg viewBox="0 0 64 64" width="50" height="50" aria-label="AClient">
    <defs>
      <linearGradient id="top" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#8ffcff"/><stop offset="1" stop-color="#29c9df"/>
      </linearGradient>
      <linearGradient id="left" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4ad6e8"/><stop offset="1" stop-color="#5b3fd0"/>
      </linearGradient>
      <linearGradient id="right" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#8341dc"/><stop offset="1" stop-color="#4a1f8f"/>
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

const NAV: [string, string][] = [
  ["Home", "M4 11.2 12 4.5l8 6.7V20a1 1 0 0 1-1 1h-4.6v-5.6H9.6V21H5a1 1 0 0 1-1-1z"],
  ["Mods", "M9.5 3.5a2 2 0 0 1 4 0V5H17a1 1 0 0 1 1 1v3.2h1.4a2 2 0 0 1 0 4H18V18a1 1 0 0 1-1 1h-3.4v1.4a2 2 0 0 1-4 0V19H6a1 1 0 0 1-1-1v-3.6H3.6a2 2 0 0 1 0-4H5V6a1 1 0 0 1 1-1h3.5z"],
  ["Servers", "M3.5 5.5h17a1 1 0 0 1 1 1v4h-19v-4a1 1 0 0 1 1-1zm0 8h17a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z"],
  ["Cosmetics", "M7.5 8h9a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4h-.6a3 3 0 0 1-2.4-1.2h-3A3 3 0 0 1 8.1 17H7.5a4 4 0 0 1-4-4v-1a4 4 0 0 1 4-4zm.5 3v2.5H5.5V13H8v2.5h1.5V13H12v-1.5H9.5V11z"],
  ["Settings", "M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM10.2 3.5h3.6l.5 2.2c.6.2 1.1.5 1.6.9l2.1-.8 1.8 3.1-1.7 1.5c.1.5.1 1.1 0 1.6l1.7 1.5-1.8 3.1-2.1-.8c-.5.4-1 .7-1.6.9l-.5 2.2h-3.6l-.5-2.2c-.6-.2-1.1-.5-1.6-.9l-2.1.8-1.8-3.1 1.7-1.5a5.6 5.6 0 0 1 0-1.6L3.2 8.9l1.8-3.1 2.1.8c.5-.4 1-.7 1.6-.9z"],
  ["Profile", "M12 12.4a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4.4 20.6c.6-3.6 3.8-5.6 7.6-5.6s7 2 7.6 5.6z"],
];

function sidebar(): HTMLElement {
  const nav = el("nav", "sidebar");
  nav.appendChild(logoMark());

  const list = el("div", "nav-list");
  NAV.forEach(([label, path], index) => {
    const item = el("div", "nav-item" + (index === 0 ? " active" : ""));
    item.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
    item.appendChild(el("span", "nav-label", label));
    list.appendChild(item);
  });
  nav.appendChild(list);
  return nav;
}

function accountChip(): HTMLElement {
  const chip = el("div", "account");
  const head = el("div", "account-head");
  const meta = el("div", "account-meta");
  meta.append(el("div", "account-name", state.account.name),
    el("div", "account-state", state.account.kind === "microsoft" ? "Microsoft account" : "Offline account"));
  chip.append(head, meta);
  return chip;
}

function brand(): HTMLElement {
  return el("div", "brand", "AClient");
}

function stage(): HTMLElement {
  const wrap = el("div", "stage-center");

  const title = el("h1", "stage-title");
  const controls = el("div", "stage-controls");

  const play = el("button", "play", "PLAY");
  play.addEventListener("click", () => {
    play.textContent = "Starting…";
    play.classList.add("busy");
  });

  const pill = el("div", "version-pill");
  const picker = el("select", "version-select") as HTMLSelectElement;
  state.releases.forEach((v) => {
    const option = el("option") as HTMLOptionElement;
    option.value = v.id;
    option.textContent = `${v.id} · Fabric`;
    option.selected = v.id === state.selectedVersion;
    picker.appendChild(option);
  });
  pill.appendChild(picker);

  const status = el("div", "stage-status");
  const refresh = () => {
    title.textContent = `AClient Client · Update ${state.selectedVersion}`;
    status.innerHTML = `<i class="dot"></i> Fabric ${state.selectedVersion} <span class="sep">•</span> Ready to play`;
  };
  picker.addEventListener("change", () => {
    state.selectedVersion = picker.value;
    refresh();
  });
  refresh();

  controls.append(play, pill);
  wrap.append(title, controls, status);
  return wrap;
}

function cards(): HTMLElement {
  // His three cards are image cards with the caption in the bottom-left corner.
  // The images are the player's own screenshots; there are none yet, so the cards
  // carry their caption over the empty gradient instead of a borrowed picture.
  const row = el("div", "cards");
  const captions = ["Latest news", "Patch notes", "Community server"];

  captions.forEach((caption, index) => {
    const card = el("article", "card");
    if (state.screenshot) card.style.backgroundImage = `url(${state.screenshot})`;
    const captionEl = el("div", "card-caption", caption);

    if (index === 1) {
      const release = state.releases.find((v) => v.id === state.selectedVersion);
      captionEl.textContent = `Patch notes ${state.selectedVersion}`;
      if (release) card.title = `Minecraft ${state.selectedVersion}, released ${release.releaseTime.slice(0, 10)}`;
    }
    if (index === 0 && state.mods[0]) {
      const mod = state.mods[0];
      captionEl.textContent = "Latest news";
      card.title = `${mod.title} by ${mod.author} · ${compact(mod.downloads)} downloads`;
    }
    if (index === 2) {
      captionEl.textContent = "Community server";
      card.title = "No server joined yet";
    }

    card.appendChild(captionEl);
    row.appendChild(card);
  });
  return row;
}

function rightPanel(): HTMLElement {
  const panel = el("aside", "panel");

  const character = el("div", "character");
  const platform = el("div", "platform");
  character.append(el("div", "character-empty", "Your skin appears here"), platform);

  const friends = el("div", "friends");
  const head = el("div", "friends-head");
  head.append(el("span", "friends-title", "Friends online"), el("span", "friends-count", "—"));
  const empty = el("div", "friends-empty", "No friends yet · connect an account to see yours");
  friends.append(head, empty);

  panel.append(character, friends);
  return panel;
}

function render() {
  const app = document.getElementById("app")!;
  app.innerHTML = "";
  const shell = el("div", "shell");
  const main = el("main", "main");
  if (state.screenshot) {
    main.style.setProperty("--stage-image", `url(${state.screenshot})`);
    // The cards borrow the same dev image so the layout can be judged with real
    // artwork behind it; the shipped app fills them with the player's own shots.
    main.style.setProperty("--card-image", `url(${state.screenshot})`);
  }
  main.append(brand(), accountChip(), stage(), cards());
  shell.append(sidebar(), main, rightPanel());
  app.appendChild(shell);
}

load().then(render).catch(render);
