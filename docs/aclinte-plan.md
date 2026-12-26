# AClinte - the queue, and the two designs that need deciding before code

Written while the first Windows build of the fork was compiling. Order comes from the
user; nothing here starts before the build is proven and the first frames are sent.

## 1. What we are building, in one sentence
The player never picks a performance mod, never tunes a JVM flag, never hand-installs a
dependency: AClinte detects the machine, installs the set that fits the exact game
version and loader, and one Play button ends in a running game. Everything it installed
or changed is listed in one place in plain words, with one control to undo it.

First target: Minecraft 26.4.1 on Fabric, on a weak laptop.

## 2. Order after the build
1. Offline and third-party accounts (Ely.by / LittleSkin). Microsoft stays the default.
   Wording: "you need to own the game", never a piracy pitch.
2. Import instead of re-download: MultiMC/Prism folders, CurseForge and Modrinth zips,
   .mrpack, a TLauncher-style .minecraft. A 400 MB re-download is the difference between
   trying AClinte and not.
3. Mirrors and resume on every download: next mirror on failure, continue a partial file.
4. Crash assistant: read the log, state the cause in one sentence (missing dependency,
   incompatible mod, wrong Java), then one button - "Solve the problem" - that installs
   what is missing and continues; if the fix is removing a mod, it names the mod and asks
   first. English first.
5. Automatic setup (the thesis above) made visible: the list of what was installed and
   the one control that undoes it.
6. Anonymised log sender, world backups before each launch, server-from-world, linked
   mods instead of copies.
7. Arabic locale behind a switch, English path untouched, then RTL, then the string
   batches. Last, and guarded: nothing in the English path changes for it.
8. LAN play last of all.

## 3. Open-to-friends: the design, and the free-hosting question
Shape: a button in the in-game pause menu ("Open to friends") starts the integrated
server; the launcher registers the session with a small relay; a friend on AClinte gets
an invite from the friends list, and anyone else gets a short code or address.

Constraints from the user: no cost to him, and his machine must not be exposed beyond
what he asked for - the relay is the only path, so the world is never directly reachable.

The relay choice is a decision, not a detail, and it needs verifying at implementation
time because free tiers change:
- a Minecraft-oriented tunnel service (playit.gg is the usual one): free tier, no card,
  but a third party carries the traffic and its terms and limits must be checked then;
- a small relay we run ourselves on a free-tier VM: more control, but a free tier that
  exists today may not exist in three months, and it becomes ours to keep alive;
- a peer-to-peer tunnel with a rendezvous service: cheapest to run, worst to diagnose
  when a player's network blocks it.

Recommendation to confirm before building: start with the Minecraft-oriented tunnel,
because it is the only one that is free today without us operating servers, and write the
launcher side so the relay is one interface - swapping it later is then a small change.

## 4. Reuse what is already on the machine
Before downloading anything - game files, Java, libraries, mods - look for it and use it.
A file that exists and verifies is never fetched again, and the same thing is never kept
twice where the two copies can drift apart.

First run scans for: an existing .minecraft, other launchers' instances, installed Java
runtimes, and existing mods folders, and offers to use each one it finds. A file counts as
present only after a hash or size check, so a half-downloaded file is repaired in place
instead of being downloaded again beside itself.
