# AClient - specification

Name: **AClient** (the mockups spell it "ACLINTE"; that is a typo).
Licence: GPL-3.0.
Stack: Tauri v2 - Rust backend, TypeScript front end, SQLite for local data.

The product is two halves:

1. **The launcher** (Tauri, Windows). Built first.
2. **The in-game client mod** (Fabric). Same visual language, inside Minecraft. Not started until the launcher's Home is real.

## Rule zero - the design is measured, not chosen

The colours, shapes, transparency and logo come from his images and nothing else. No
colour picked by us, no new logo, no "close enough".

This is mechanical, not a promise: `tools/design-tokens.py` samples the actual pixels
of his JPGs and writes `src/design/tokens.json` and `src/design/tokens.css`. Every
screen draws from those tokens. Measured so far, from the Mods Manager image
(1344x756): page `#0d1218`, sidebar `#1b2128`, main column `#151e29`, right panel
`#0f141c`, accent cyan `#29c9df` with `#57f7f9` at its bright end, sidebar width 97px.

To change a value, re-run the sampler on the image; never edit a token by hand.

## HUD (in-game overlay)

Its own component, drawn exactly as his images show it: the WASD key cluster lighting
as the keys are pressed, the FPS readout, ping and the CPS counter. Every number is
measured from the running game - real frames per second, real latency, real clicks per
second. Nothing painted, nothing invented. Positions and styling come from the
mockups, like everything else.

The key indicators are live, not static art: pressing W turns the W key white for as
long as it is held, the same for A, S and D; a mouse click lights the click indicator
and the CPS counter follows the real click rate. The HUD reads the real input state
every frame - no painted-on highlight.

## The rule that governs every screen

Everything inside a screen is real. Real Modrinth projects with their own icons,
versions and download counts. Real Minecraft versions from Mojang's manifest. Real
servers from the player's own history. The account's own skin. No invented names, no
stock art, no decorative defaults. When there is no real content, the screen says so
or leaves the element out - it never fills the space with something made up.

World art: no Minecraft screenshot or asset is redistributed in the app (Mojang's
usage guidelines count screenshots taken from the game as their assets, and the
allowance covers sharing your own gameplay, not shipping it inside a product). So
the artwork is the player's own: the newest screenshot from their screenshots
folder, or the instance's own world thumbnail. Empty state otherwise.

## Launcher screens

1. **Home** - sidebar, large artwork stage carrying the instance title, the PLAY
   control and the version selector, news/patch cards beneath, right panel with the
   character on its platform and the friends list. Friends appear only when there
   are real friends to show.
2. **Mods Manager** - title and one-line description, account chip, search and
   Add Mod, filter row (All Mods, Performance, PvP, HUD, Visuals, Installed), two
   columns of mod cards with real icon, name, version, category, description, gear
   and enable toggle, bottom status strip with the active count, loader version and
   Check for Updates.
3. **Servers** - real server data where it can be fetched. If a live ping is not
   possible, show the real name and address and say the status is unknown rather
   than inventing player counts.
4. **Cosmetics** - only if the launcher actually ships cosmetics. Otherwise the
   screen waits or shows honestly empty.
5. **Settings**
6. **Profile**

Shared shell: sidebar with icons and active state, account chip top right, screen
title with a one-line description, bottom status strip, right-hand character panel.
Gradient, character platform and friends panel stay as drawn.

## In-game (client mod)

- **Pause Menu**: AClient mark and version, Back to Game, AClient Settings,
  Advancements, Statistics, Options, Open to LAN, Disconnect / Quit to Title, footer
  with the client version and the connected server.
- **Settings Menu**: tabs for HUD & Visuals, Mod Manager, Resource Packs,
  Performance, Cosmetics; Reset Defaults, Save & Apply, Back to Menu.
- **Title Screen**: AClient mark and version, Singleplayer, Multiplayer, Settings,
  Mods & Packs, Cosmetics, then Options, Language, Quit Game; the account's skin
  with Change Skin and Cosmetics Wardrobe; the last-played server card with its live
  online count and Quick Join; footer with the Minecraft version and loader.

The character is the account holder's own skin everywhere it appears: the Microsoft
account's skin when signed in, the offline player's own chosen skin otherwise, a
plain default only when they have never set one. Never Steve as decoration.

The last-played server card is the last server the player actually joined, from
their own history. No server, no card.

## Toolchain

- Rust cross-compiles to Windows from Linux: proven (cargo-xwin + MSVC CRT, a real
  PE32+ x86-64 exe).
- The Tauri Windows build compiles here but slowly (one core).
- The Windows **installer** (NSIS/MSI) needs Windows tooling; a windows-latest CI
  runner is the only place the app can also be run and seen.

## In-game menu structure (settled)

The **Pause Menu is the base**. Every button inside it opens its own panel; the
panels are not separate top-level menus.

Pause Menu: AClient mark and version, Resume, AClient Settings, AClient Optimizer,
then Options, Mods, Servers, Advancements, Disconnect, version footer.

Panels opened from it:

- **Settings** - tabs: HUD & Visuals, Mod Manager, Resource Packs, Performance,
  Cosmetics. Reset Defaults, Save & Apply, Back to Menu.
- **Optimizer** - three one-click presets (Balanced, Max FPS, Ultra Potato), five
  smart optimisation toggles (entity culling, particle and weather limiter, chunk
  renderer, dynamic lighting cache, memory garbage collector), Back to Pause and
  BOOST NOW.
- **Mods**, **Servers**, **Advancements** - their own panels.

**Numbers rule:** the FPS figures in the mockup (60 to 118, +96%, stutter -82%) are
placeholders. The Optimizer measures the real frame rate before and after and shows
the true difference. An invented number is never displayed, on any screen.

## The overlay lives in a companion mod (settled 23 Dec 2026)

A launcher cannot draw inside Minecraft's window, so the pause menu, the HUD and the
Optimizer panel are drawn by a companion mod that AClient builds and puts in the
instance's mods folder. One jar per loader: Fabric first, then NeoForge, from one
source tree.

The mod must run with the launcher closed, because the player will also start the game
without it. It measures its own numbers from the game - frame rate, latency, clicks -
and anything that would need the launcher is left out rather than shown as a guess.

Minecraft 26.4.1 has no public mappings: its metadata carries no `client_mappings` and
yarn's newest version is 1.21.11. The mod therefore builds against 1.21.11, which the
launcher also supports, and the app says plainly which versions have an overlay build
instead of pretending every version has one.

## Authoritative spec (his voice note, 23 Dec 2026)

This section supersedes anything looser written above. In his order:

1. **Design: copy his screens exactly.** Pixel for pixel, as drawn. Nothing designed
   from our own head.
2. **Cosmetics are visible only to other people running AClient** - the Essential
   model. You see yours, other AClient users see yours, nobody else does.
3. **First launch auto-downloads the optimisation mods** (Sodium and the rest). If
   the player picks a vanilla version, the launcher converts it to Fabric and
   installs them into it.
4. **A "+ Create" button sits next to Play.** It opens a picker for version and
   loader; pressing Create downloads AClient Menu and AClient Optimizer into that
   instance automatically.
5. **AClient Menu, AClient Optimizer and the title screen must work across Minecraft
   versions.** Start with 1.21.11, then expand to the versions people actually play.
6. **Every download happens automatically, with no errors.** He wants the code
   reviewed again and again, and the app walked as a normal player from four
   different angles, pressing every button.
7. **AClient Settings has a control to load mods inside the running game** without a
   restart.
8. **AClient Optimizer must genuinely work** - real maximum FPS and a real effect,
   not a painted panel. Closing background processes is deferred to a later
   conversation.
9. **Mods panel:** the installed mods, each switchable off and on.
10. **Servers panel:** host a server from the world you are in, get an address to
    give a friend, and the server closes when the host leaves. Casual,
    friend-to-friend hosting.



## Focus Mode (real screen)

Before a launch, Focus Mode lists the **actual background processes running on his
machine** - their real names and the real RAM each one is holding - with a tick beside
each. He ticks what should be closed, and they are closed before the game starts.
A real process list, never a canned one.

## Versions and loaders (settled)

**Minecraft 1.19 to the latest release, on Fabric, NeoForge and Forge** - a build of
AClient Menu and AClient Optimizer for each of the three. Quilt is not included, and
nothing below 1.19 is.

Order of work: **Fabric first** (his own instances run Fabric), then **NeoForge**, then
**Forge**.

**Vanilla path:** if he presses Start while the instance is vanilla, the launcher
converts it to Fabric and installs the optimisation mods automatically.

## Features he approved (build these)

1. **Crash reader** - when the game dies, read the crash log, name the guilty mod in
   plain words, offer a one-click disable.
2. **World backup before each launch**, restorable in one click.
3. **Server check before joining** - ping, version and loader, so the player knows
   before trying.
4. **One-click repair of a broken instance** - fix only what is missing instead of
   re-downloading everything.

## Standing permission to add features

He gave standing permission: add sensible features without asking first. The rule is
build, then report each one with a line on why. No permission-asking for this class of
work.

## Version range (settled)

AClient Menu, AClient Optimizer and the title screen target **Minecraft 1.19 up to the
newest release**, on **Fabric only** - the range that covers the largest number of
people actually playing. Build for 1.21.11 first, then the rest of that range.

Below 1.19 (1.8.9 for the PvP crowd) needs a different loader and is a separate piece
of work. Do not spend effort there yet.

Two limits already told to him, and they stand:

- "All versions" is now scoped: 1.19 to the latest release. Below that is separate.
- A brand-new mod cannot be loaded into a running game: Minecraft loads mods at
  startup. Enabling and disabling existing mods can be instant; a new one needs one
  quick restart.


## Reporting cadence

He wants updates in batches of three finished things, each with a picture from inside
the game. Work stays itemised so three real finished things can be counted, and every
batch carries an in-game screenshot rather than only a launcher render.

## Interaction layer - no exceptions

Every interactive element anywhere in AClient - title screen, main menu, ESC pause
menu, settings, optimizer, mods, servers, advancements, cosmetics, the launcher
screens - gets, from one shared system rather than per screen:

- a hover state and its own hover sound
- a press sound and a pressed state
- a smooth transition between every state (nothing snaps)
- a visible focus ring and a keyboard equivalent (Enter/Space to activate, arrows
  inside a group, Escape to leave)

If a control cannot do all of that, it does not ship. The layer lives in
`src/interaction.ts`; the sounds are synthesised with WebAudio so there are no audio
assets and no licensing question, and each control kind has its own voice.


## Effect layer - same rule as the sounds

Visual effects, not plain buttons: particles, glow, subtle reflections, motion
trails and transitions between screens, from one shared layer every screen draws
from (`src/vfx.ts`, wired into `src/interaction.ts`).

Discipline, because it must never cost frames while the game runs:

- effects serve feedback - hover, press, screen change, launch, a warning - and
  nothing else is decorated
- one canvas for the whole app, a hard cap on particles, a few hundred milliseconds
  per effect, and the animation loop stops when the last particle dies
- effects are suspended entirely while the game is running
- `prefers-reduced-motion` turns motion off and keeps the feedback


## Self-review gate before any screenshot

Nothing goes to Main until it has passed this, on every screen, every time:

1. Open the screen at the real window size, and at 1280x720 and 1920x1080.
2. Compare it against his reference image for that screen (37727 for Mods, 37726 for
   Home, and so on) for: content filling the full width and height with no dead space
   at the sides or the bottom, card scale matching the reference, alignment, spacing
   rhythm, no clipped or overflowing text, no missing or placeholder icon, no
   half-empty rows.
3. Fix what fails, then shoot again.
4. The report says which screens were reviewed and what was fixed - never just "done".

Obvious visual defects are ours to catch. He should never have to point one out.

## Cosmetics: his wardrobe (37729), not an invented layout

Title "Cosmetics Wardrobe", sub "Equip capes, wings, hats and custom animations". One
line holds the filter chips (All, Wings, Head, Capes, Equipped with a live count) and
the search box. The grid is a responsive column count, art on top of each card, name
and tier tag beneath it, an Equip button on every card; an equipped card takes the
accent border. The character in the right rail wears what is equipped - his drawing
puts the character there, so there is no second preview panel in the page body. The
footer says how many of the catalogue are equipped and which ones. All six designs are
AClient's own SVG under GPL-3.0.

## The scroll fold

A card cut by the bottom of a scrolling region reads as a clipped card, so every
scrolling screen carries a soft fade at the fold: the grid fade on Mods and Cosmetics,
a sticky fade at the bottom of Settings and Profile. It never takes a click.

## Settings and Profile carry facts, not switches

Both fill the window. Settings: Java, memory, loader, game directory, language; the
four built-in features with their real state; About with version, licence, loaders and
the repo address. Profile: account, instances, every equipped piece with slot and tier,
sign-in state (Microsoft dormant, offline accounts work end to end, what it needs), and
what happens to the player's data. A control that does nothing does not appear on
either screen.

## One source for equipped cosmetics

The wardrobe writes the equipped set; the rail figure and Profile read it. If two
screens ever disagree about what is worn, that is a defect, not a stale render.

## The front end calls Rust, and CI proves it

In the packaged app the screens read the version manifest, the Java runtimes and the
instances from the Rust commands, and PLAY creates the instance and hands it to Rust to
resolve, download and launch. The dev proxy is only the browser fallback, and the status
line says so in amber when the Rust side is not there. The Windows workflow runs a self
test after the screenshots: the installed app calls the real commands in order and
writes each answer into the Home status line, which the runner photographs, so the
invoke path is proven in the installed app rather than in dev.

## The rail carries the account, not a figure

His decision, after the figure was measured against his mockup: there is no figure on the
rail at all, on any screen. Not a model, not a flat stand-in, not an empty frame where one
used to be. The rail opens on who is signed in - PLAYER, the name, the state of the skin,
and the Choose a skin control - and then carries the instances, and then the friends list.

The instances block is function, not filler: the last three instances he launched, each
row with its real name, Minecraft version and loader, and a Play button that launches that
instance. An instance that has never been launched does not claim to be history: with no
history the block shows the newest instance instead and says nothing about there being no
history. The rows are the launcher's own database records, and the Play button is the same
launch the Home button runs.

## The rail figure is his figure (superseded)

This section is kept because it records what the figure was measured from, and it no
longer describes the product: the figure has been removed by his instruction.

The player on the pedestal is the real Minecraft model, and its build, size and stance
are measured from his Cosmetics mockup rather than chosen: the slim build, three-pixel
arms flush against the torso, the figure sized to the plate (about 1.1 figure-heights
per plate width), and a three-quarter turn it sways around instead of a full spin,
because a full turn spends half its time hiding one arm behind the torso. A skin the
player brings keeps whatever build its own texture declares.

## The in-game menu belongs to AClient

The launcher cannot draw inside Minecraft's window, so the companion mod does. Escape
opens AClient's own pause menu, laid out from his 37740 mockup: the mark and "ACLIENT /
GAME PAUSED", the gradient Resume bar, AClient Settings, the Optimizer, a grid of
Options, Mods, Servers and Advancements, Disconnect, and the version of the running jar.
Every row does the thing it says. AClient Settings holds only AClient's own two
switches, saved in the game's config folder, and with the pause menu switched off Escape
behaves exactly as vanilla. The Optimizer shows the frame rate the game reports and sets
the game's own view distance; it never claims a boost it did not make. The mod runs
without the launcher: anything that would need the launcher is not drawn.

## A proof is a photograph from inside the game

A menu is not done when it compiles. The Windows workflow builds the companion jar,
installs it into the instance the launcher made, launches the game, presses Escape and
photographs the pause menu, then opens the Optimizer and photographs that too. Those two
pictures are the proof, and the step can never fail the launcher build.

## Windows long paths

NeoForge's installer writes library paths that pass 260 characters under the app's data
folder, and Windows then fails with "the filename or extension is too long". The file
operations that go deep use the extended-length path form on Windows. The data folder
stays where the player expects it.

## The in-game card is measured, not judged by eye

His 37740 is the spec for the pause card and the optimizer, and its numbers are taken
in pixels: the card sits at x 199-472, y 168-617 of the 1344-wide reference, so 273 by
449 px at a width-to-height of 0.608; a row is inset 19 px from each side edge, rows are
39 px tall, the gap between them is 7 px, and the mark is a 54 px isometric cube 19 px
in from the edge. Those measurements, divided by the 1.91 screen pixels his card gets per
unit, live in `mod/src/main/java/dev/aclient/mod/AClientMetrics.java` and every in-game
screen builds to them. Two numbers could not be read off his image - the corner radius
(the border glow is 2-3 px thick and the curve cannot be separated from it) and the tile
height (the tile fill is within about 10 luminance of the card background) - and both are
marked as such in that file with what was used instead.

The type is set once for the card, in the font entry, at his ratios: the ui font is size
6 because his subtitle cap is 2.6% of the card width, and the wordmark's own font entry
is size 8 because his cap is 3.7%. No screen scales a label on its own. If a label does
not fit at that size, the label is too long or the row is too narrow, and that is what
changes.

The mark is the launcher's own isometric cube - the same shape the rail draws - filled
with the accent gradient and edged so its three faces read. There is no second mark. The
wordmark is spelled ACLIENT; his mockup spells ACLINTE and that spelling is not copied.
The hairline runs all the way round the card, following the corner arcs and fading along
the edge.

## The optimizer's rows are mechanisms, not switches

Every row of his step-2 panel ships with a real mechanism and a measured number, and no
row is dropped or greyed:

- Smart Entity Culling: a client mixin that skips entities beyond the cull distance, and
  counts the skips.
- Particle & Weather Limiter: the game's own particle option plus a rain and snow render
  skip.
- Chunk Render Optimizer: drops the view distance and lets the game free those chunk
  meshes. Its description says that, because "smart memory unloading" is not what it does.
- Dynamic Lighting Cache: a client mixin on the lightmap's per-frame rebuild that keeps
  the texture while the time of day, weather and gamma are unchanged, and counts the
  rebuilds it skipped. The key does not name a night vision potion, so the texture is
  rebuilt at least twice a second anyway.
- Memory Garbage Collector: runs the collector and reports the heap used before and after,
  read from the JVM.

A switch that is on must be doing something the game would not do otherwise, and every
number on the panel comes from a measurement. Where a preset cannot honestly move the
frame rate as far as his mockup shows, the card prints what it actually moved.

The optimizer panel takes its share of the game window's width from the same
measurement: his step-2 panel runs x 785-1230 of the 672 px wide screenshot it is drawn
in, which is 445 px, 66%, and that is `AClientMetrics.PANEL_SHARE`. Its frame-rate card
carries the gauge, the number at the wordmark's size, the boost line, and a line of what
was actually measured - the frame rate's spread over the samples the game reports - or
"measuring" while there is nothing to report. Every switch logs the state it was flipped
to, and the panel logs all four counters when it closes, so the proof that a mechanism
fires is a number in the game's log and not a picture of a switch.

His drawing is a picture of the card with the pointer on it, so the hover state is part
of the spec and not an extra: the optimizer row fills with his green gradient and its
label goes white-on-green while the pointer is over it, and drops back to the dark row
with green text when the pointer leaves. The other rows brighten the same way, keeping
the at-rest look his drawing shows. The Windows proof photographs the card in both
states - the pointer on that row for the closing shot, and away from the card for a
rest-state shot - because the card has to look right when nobody is on it too.

## The seven marks on the pause card

His rows carry drawn marks, not blocks: a cog for Settings, a bolt for the optimizer,
sliders for Options, a puzzle piece with a small cog for Mods, a globe with a server rack
for Servers, a cup for Advancements, and a door with an arrow for Disconnect, with a
filled triangle on Resume. They are drawn as strokes in a 20x20 design box scaled to the
size the row asks for (14 units in a row, 13 on the resume bar), sit 16 units in from the
row's left edge with the label at 37, and carry his two-tone palette. Where a mark exists
in the launcher's own rail (the cog, the puzzle, the globe) it is the same mark redrawn
for the canvas, because the rail is SVG in the web UI and the card draws in Java.

The test for every mark, and it is Main's: shrink it to the size it is actually drawn at,
look at it at that size, and ask whether the object can be named from the shape alone. A
ring with eight spokes fails it (the spokes close into a block), so the cog is one
toothed silhouette; a puzzle piece with a notch and thin edges fails it, so the piece has
one bold knob on its top edge and the small cog sits clear of it at the lower right.

Size comes from his own card before any shape is drawn. His Mods mark is 25 px across on
a card 273 px wide, 9.2 per cent; the marks here are 25 px on a card 265 px wide, 9.4 per
cent, and before that pass they were 5.8 per cent, which is why no amount of redrawing
could make them nameable. A mark drawn too small cannot hold detail.

The Mods gear is drawn as a fixed pixel shape rather than a disc with notch lines across
it. At the eleven pixels it gets, four notches broke the rim into loose specks with the
hole lost between them; three notches leave each tooth a whole pixel, and the hub inside
the hole is what makes it read as a gear rather than a ring, which is what his own gear
has. Eleven pixels rather than nine is deliberate: three notches and a hole do not fit in
nine without going back to specks.

## The frame-rate card

His card has no number inside the gauge. It has his gauge on the left with its needle
sweeping up from the base of the dial, the boost line beside it with the after figure in
his green, and the current frame rate under that in grey. Ours reads the same way:
`FPS BOOST: <before> -> <after> FPS (+/-%)` with the after figure green, then
`Current: <fps> FPS` with the measured spread when there is one. The chosen preset is his
dark green fill with a bright green edge and white lettering.
