# Where AClinte stands

Written for the morning read. Everything here is what the code does or what a build
showed; anything not yet proven by a build is marked as such.

## Proven by a build

- The launcher compiles and runs on Windows from `fork-base`, as a Skia/Freya app.
- Home, Versions and the cluster row render with our mark and wordmark in the title bar,
  real Mojang art, and the real version list.
- Setup accepts the bundled terms and creates exactly one cluster ("AClinte is ready with 1
  cluster(s)").
- An offline account is added with nothing but a name ("Added offline account Ahmed").
- A cluster can be created and its game files downloaded: "Play is ready to play".
- The five performance mods install from Modrinth with real versions: Sodium, Lithium,
  FerriteCore, Krypton, ImmediatelyFast.
- The setup wizard renders on a clean machine, with our own terms and privacy text inside
  the program, and the launcher's data folder under our own organisation name.
- **A game starts.** "✓ 26.4.1 Fabric is running (pid 5692)": the launcher found no Java
  runtime, answered its own question because the answer was safe, downloaded Java, and
  started Minecraft. The game is not running thirty seconds later on a runner with no GPU;
  the game's own log is captured from the next run on to say why.

## Not yet proven

- A game staying open. It starts and exits on the CI runner: the log says "Failed to create
  backend Vulkan - Vulkan is not supported" and then aborts on the OpenGL path with "No
  context is current". The runner has no graphics driver; that is the cause, read rather
  than assumed.
- Anything on a real player's machine with a graphics card, which is the only place a game
  frame can come from.
- Anything on a machine other than a CI runner: no GPU, no second machine, no Windows
  version other than the runner's.

## What changed from upstream, and why

- The product name, the icon, the wordmark and the artwork are ours.
- Terms and privacy are ours and ship inside the program; crash reports have no address
  unless a build sets one; every support link points at our repository.
- Offline accounts need only a name.
- The first run makes one cluster on the newest version with Fabric and installs the
  performance set into it, instead of seven clusters and a bundle picker. The cluster is a
  plain modded one, so it does not pull the upstream bundle's mods (OneConfig, ChatTweaks,
  their voice chat) into a new player's game.
- Wardrobe, the APIs settings tab, the skin drop handler, the Discord invite, the
  updater's upstream key and the Polyfrost status dependency are gone or off.
- The command line is `aclinte`, and every hint it prints matches.

## Known gaps

- No game launch proven yet (see above).
- The window does not fill the screen on its own; the capture sets its size.
- The status bar still has an indicator for Polyfrost's status page.
- Version metadata, the warning list and crash remedy data still come from Polyfrost's
  servers. Nothing breaks without them, but they are theirs.
- Arabic: no upstream locale exists, so it is ours to write, and it is last by design.

## Before a certificate can be issued

- **Two-factor authentication on GitHub is required for every person on the team** (SignPath
  Foundation's terms). One maintainer, so one account: `ahmohu123-ctrl` needs 2FA switched on.
  GitHub already told him in December that it is required by 30 January.
