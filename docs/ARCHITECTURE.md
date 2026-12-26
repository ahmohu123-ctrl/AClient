# AClient architecture

What the three reference products actually do, verified against their own source and
sites, and the shape AClient takes because of it. Written before the build, so the
build follows it rather than improvising.

Sources are listed per section. Where something could not be verified it says so
instead of guessing.

---

## 1. The Modrinth App - the closest blueprint

Open source (GPL-3.0), Tauri, Rust core with a Vue/Nuxt front end.
Repo: https://github.com/modrinth/code

### Shape

```
packages/app-lib/        the whole launcher core, a Rust library
  src/api/               one module per surface, each exposing #[tauri::command]s
  src/install/           instance creation, loader install, repair, recovery
  src/launcher/          building the java command line and running the game
  src/state/             SQLite state: instances, users, java, settings, cache
  src/util/              fetch, io, jre, jars
apps/app/                the Tauri shell around app-lib
apps/app-frontend/       the Vue front end
packages/minecraft-meta-*  typed Mojang metadata models
packages/modrinth-skin-rendering  skin/cape rendering helpers
```

The lesson is the split itself: the front end holds no launcher logic, the Rust
library holds all of it, and the Tauri commands in `api/` are a thin translation
layer. Every command is one user-visible operation (`install_create`, `jre_install`,
`process_launch`, `minecraft_auth_*`), not a generic database or filesystem door.

### Java provisioning

`api/jre.rs` and `util/jre.rs`: they look for JREs already on the machine
(`find_filtered_jres`), read the version out of each, and when a version is missing
they download a JRE from Adoptium and unpack it under the app's data directory. The
launcher never requires the player to install Java.

### Loaders

`install/` contains the per-loader install paths plus `recovery.rs` and
`diagnostics.rs`. Instances are created by writing a launcher profile that names a
loader and a version, then running that loader's own installer logic in Rust rather
than shelling out to a GUI.

### Microsoft authentication

`state/minecraft_auth.rs` implements the whole chain in one place:

```
GetDeviceToken -> SisuAuthenticate -> GetOAuthToken -> RefreshOAuthToken
  -> SisuAuthorize -> XstsAuthorize -> MinecraftToken -> MinecraftEntitlements
  -> MinecraftProfile
```

It is a device-code flow with an XSTS exchange, and it also mints a per-device
P-256 key pair ("device token") that Microsoft's newer endpoints expect.

### Token storage - where we deliberately do better

`migrations/20240711194701_init.sql` shows:

```sql
CREATE TABLE minecraft_users (
  uuid TEXT NOT NULL, active INTEGER NOT NULL DEFAULT FALSE,
  username TEXT NOT NULL, access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL, expires INTEGER NOT NULL,
  PRIMARY KEY (uuid)
);
CREATE TABLE minecraft_device_tokens (
  id INTEGER NOT NULL CHECK (id = 0), uuid TEXT NOT NULL,
  private_key TEXT NOT NULL, x TEXT NOT NULL, y TEXT NOT NULL, ...
);
```

Refresh tokens, access tokens and the device private key sit in the SQLite file in
plain text. That is the one thing AClient must not copy: our tokens go to the OS
credential store (Windows Credential Manager, macOS Keychain, libsecret on Linux)
and SQLite keeps only the account id, name and expiry. A stolen `aclient.db` then
contains no credential.

---

## 2. OneClient / OneLauncher - the in-game side

Open source (GPL-3.0). Repo: https://github.com/Polyfrost/OneLauncher
Site: https://polyfrost.org/projects/oneclient

- The launcher is Rust, and its GUI is drawn with Freya (a Rust GUI library on
  Skia) rather than a web view. The whole thing is a Cargo workspace; the app crate
  is `oneclient_app`.
- OneClient itself is not a launcher: it is a **modpack**. You install it as a
  Modrinth modpack on 1.21.1+ or as a Prism instance on 1.8.9, and the launcher
  installs and runs Fabric (or Ornithe on 1.8.9) for you.
- The in-game UI is **OneConfig**, a Java library mod that every Polyfrost mod
  registers its settings into. That is how one settings screen edits fifty mods:
  the UI is a shared library inside the game, not something the launcher injects.
- There is no cosmetics marketplace; the differentiator is the mod pack and the
  in-game configuration surface.

The idea worth taking: a single in-game UI library that all of our mods and HUD
modules register into, so settings never fragment per mod.

The idea to reject: drawing the launcher in a native Rust GUI toolkit. It is more
work per screen and it cannot reuse the web front end we already have.

---

## 3. FastClient - the closed one

Site: https://fastclient.net/ (closed source; everything below is from the site and
is stated as the site states it, not verified in code)

- Launcher plus client for Windows, macOS and Linux: built-in FPS boosts, install
  your own Fabric mods, free skins and capes chosen inside the launcher, cross-server
  chat, friends list with what they are playing, playtime tracking, and an in-game
  HUD (FPS, coordinates, direction) with a drag-to-place editor.
- The site shows a launcher that picks a profile and presses Play, browses mods,
  resource packs, shaders and modpacks with an "Installed" marker, a 3D cape preview
  you can rotate, and a friends panel.
- How it provisions Java and Fabric is not documented publicly. The profile-per-
  version model and the "pick a version and play" flow imply the same
  provision-on-demand approach the other two use; we should not claim more than that.

What it proves matters to players: capes with a 3D preview, playtime, and friends
presence are not extras - they are the reason people pick one launcher over another.

---

## 4. What AClient becomes

Tauri v2, Rust backend, TypeScript front end, SQLite, GPL-3.0 - the same skeleton as
the Modrinth App, which is the right skeleton, with three differences: tokens in the
OS credential store, a loader matrix of Fabric + NeoForge + Forge across 1.19 to
latest, and our own cosmetics and HUD.

### Crate and folder layout

```
src-tauri/src/
  main.rs                 thin: builds the Tauri app
  commands/               one module per surface, each a #[tauri::command] wrapper
    instances.rs  versions.rs  java.rs  launch.rs  auth.rs
    mods.rs  servers.rs  cosmetics.rs  settings.rs  diagnostics.rs
  core/
    instance/             create, repair, recover, disk footprint
    java/                 find, download (Adoptium), validate
    loader/               fabric.rs neoforge.rs forge.rs - install per version
    launch/               argument building, process supervision, log tail
    auth/                 microsoft device-code chain, token store in keyring
    cosmetics/            catalogue, ownership, cape/wing rendering data
    backup/               world snapshot before launch, restore
    crash/                parse crash reports, name the guilty mod
  db/                     sqlx migrations and queries
  state.rs                the app state handle
src/                      the front end (TypeScript, no launcher logic)
```

### Decisions, one line each

- **Shell**: Tauri v2 with a web front end, because the Modrinth App proves it works
  at this scale and because our screens are already HTML.
- **Auth**: the full device-code chain above, in `core/auth`, with a per-device key
  pair; tokens in the OS credential store, never in SQLite.
- **Java**: find first, download from Adoptium second, never ask the player to
  install Java.
- **Loaders**: one module per loader, each installing into a version-isolated
  directory; Fabric first, then NeoForge, then Forge; every build smoke-launched by
  CI before it is offered.
- **Instances**: a profile per version+loader, with mods, configs, worlds and
  screenshots inside it; repair fixes only what is missing.
- **Downloads**: what the launcher has really fetched onto the machine - versions,
  Java runtimes, the shared libraries and assets, and the mod jars in instances - read
  from its own folder, newest first, with each row opening the folder it sits in. (The
  cosmetics wardrobe was withdrawn on 26 Dec: it is not a screen any more.)
- **HUD**: a Fabric mod with a module registry, drag-to-place editor, and the live
  key indicator and CPS counter the design asks for.
- **Crash reader**: parse the crash report and the mod list, name the mod, offer a
  one-click disable; the same shape Fanatic ships.
- **Backups**: copy the world to a timestamped snapshot before each launch, restore
  in one click, prune by count and size.

### Build order

1. Home real, in the dev server and in the packaged app.
2. Instances, Java and Fabric install, launch, with the real Mojang chain.
3. The other screens.
4. Downloads, HUD and the client mod.
5. NeoForge, then Forge, across the version range.
