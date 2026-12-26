# AClient

An open-source Minecraft launcher. Tauri v2 with a Rust backend, a TypeScript front
end and SQLite for the launcher's own data. GPL-3.0-or-later.

The source is open so that nobody has to take a downloaded .exe on trust: the
installer in the build artifacts is built from this tree by GitHub Actions, and the
whole launcher can be read, audited and rebuilt by anyone.

## What it does

- Home, Versions, Mods, Servers, Downloads, Settings and Profile screens, drawn to the design
  in `docs/SPEC.md`.
- Instances per Minecraft version, Fabric first, with NeoForge and Forge to follow.
- Real data throughout: versions from Mojang's own manifest, mods and icons from
  Modrinth, the player's own skin and screenshots.
- Crash reader that names the guilty mod in plain words, world backup before each
  launch, a server check before joining, and one-click repair of a broken instance.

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

## Licence

GPL-3.0-or-later. See `LICENSE`.

AClient is not affiliated with Mojang or Microsoft. It downloads and launches
Minecraft for people who own it; it does not ship Mojang's game assets.
