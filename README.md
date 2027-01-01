# AClient

An open-source Minecraft launcher for Windows. Tauri v2 with a Rust backend, a TypeScript
front end and SQLite for the launcher's own data. GPL-3.0-or-later.

![AClient home screen](docs/home.png)

The source is open so that nobody has to take a downloaded .exe on trust: the installer in
Releases is built from this tree by GitHub Actions, and the whole launcher can be read,
audited and rebuilt by anyone.

## Download

[Releases](https://github.com/ahmohu123-ctrl/AClient/releases) - the current build is
`AClinte_0.3.0_x64-setup.exe`. Windows SmartScreen warns because the installer is not
code-signed: choose **More info**, then **Run anyway**.

## What it does

- Home, Versions, Mods, Servers, Downloads, Settings and Profile screens, drawn to the design
  in `docs/SPEC.md`.
- Instances per Minecraft version, Fabric first, with NeoForge and Forge to follow.
- Real data throughout: versions from Mojang's own manifest, mods and icons from
  Modrinth, the player's own skin and screenshots.
- Crash reader that names the guilty mod in plain words, world backup before each
  launch, a server check before joining, and one-click repair of a broken instance.

## Status

v0.3.0 is the current build and it is early software. The launcher installs the game, Java
and Fabric and starts it; the in-game client is a separate project and still being finished.
Expect breakage, and open an issue with the log when something fails.

## Run it

```bash
npm install
npm run dev        # front end in a browser at http://localhost:1420
npm run tauri dev  # the real desktop window (needs Rust and the platform's Tauri prerequisites)
```

Build the desktop app:

```bash
npm run tauri build
```

On Windows that produces an NSIS installer under
`src-tauri/target/release/bundle/nsis/`.

## Layout

```
src/            front end: main.ts, styles.css, design tokens sampled from the design
src-tauri/      Rust backend and Tauri configuration
docs/SPEC.md    the specification, including the design rules the screens follow
tools/          design token sampler
```
