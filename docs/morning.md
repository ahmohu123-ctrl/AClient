# Morning

## The one line

AClinte builds, runs, and puts a person in Minecraft from one button: setup makes one
cluster on the newest version with the performance set inside it, a name is enough to play,
and the game starts. Everything below is the detail behind that sentence, including what is
still wrong.

## What a player gets, proven by a build

1. Open the launcher on a machine that has never seen it.
2. The wizard: welcome with his artwork, where the data lives, our own terms and privacy,
   language, the account, and a summary. English only.
3. Setup makes **one** cluster: 26.4.1 Fabric, the newest version, with Sodium, Lithium,
   FerriteCore and ImmediatelyFast installed from Modrinth. Krypton has no 26.4.1 build yet
   and says so.
4. An offline name is enough to play; no Microsoft sign-in is required for it.
5. Play: the launcher finds no Java, downloads it, and starts the game -
   "26.4.1 Fabric is running (pid 2756)".

## What is still wrong or unproven

- The game starts and exits on the CI runner within thirty seconds. Read from its own log:
  "Failed to create backend Vulkan - Vulkan is not supported", then an OpenGL abort with "No
  context is current". The runner has no graphics driver. No frame of Minecraft on screen
  can come from it.
- No frame of a game actually rendering, for the same reason. That needs a machine with a
  graphics card.
- The notification bell shows a count while the panel says "No notifications".
- The wizard's import step now defaults to copying his worlds and names them; whether the
  copy itself works has not been exercised end to end.
- The optional Iris prompt still appears at launch, from bundle metadata.
- Version metadata, the warning list and crash remedy data still come from Polyfrost.
  Nothing breaks without them; they are theirs.
- The status bar still watches Polyfrost's status page.
- Arabic: no upstream locale exists, so it is ours to write. Last, and behind a switch.

## Removed this morning, by his decision

Wardrobe and its cosmetics page (six and a half thousand lines), the cloud sync row, the
share button in the export dialog, and the status bar's watch on Polyfrost's status page.
The bundle catalogue is still in the UI and the command line: that is the next removal.

## What is next, in order

1. Read the game's log and settle why it exits on the runner.
2. Cut the wizard to the three decisions (welcome, terms, name) and move the data folder
   into Settings; the startup path has to create the folder itself first.
3. The crash assistant: mirror the known-crash data, and get a real crash in front of it.
4. Focus Mode.
5. Arabic, guarded.

## The build he can run

Version 0.2.0, published as a Windows installer from a v0.2.0 tag:
https://github.com/ahmohu123-ctrl/AClient/releases/tag/v0.2.0

It is unsigned, so Windows shows the unknown-publisher warning; it installs per user under
AppData, so it needs no administrator. The installer metadata says AClinte, not Polyfrost.

## The frame set

- `aclinte-firstrun-01..04`: the wizard - welcome with his artwork, data folder, terms,
  language.
- `aclinte-01-first-screen`: Home after the first run, one cluster, one Launch button.
- `aclinte-gear-215`: Browse Mods with the performance set already marked Bundled.
- `aclinte-03-versions`: the version list with real Mojang art.
