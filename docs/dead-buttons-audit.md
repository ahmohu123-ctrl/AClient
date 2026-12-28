# No dead buttons - the audit, as it stands

Rule: every control either does something real or it is removed. Inherited screens that
only worked with Polyfrost's services are the first place to look, because for our users
they are a button that opens nothing.

## Found and fixed
- **Help** pointed at `discord.gg/polyfrost` (platform.rs, HELP_URL). That is somebody
  else's support server. It now opens our own issues page,
  https://github.com/ahmohu123-ctrl/AClient/issues.

### Measured 28 December, before cutting it
The share path is not one button behind one flag: `ExportInstanceModal` carries the upload
flow, the share code box, the owner check and the collaborator list, and the export modal's
whole second half is built around them (`share_tile`, `share_view`, `code_box`,
`OwnerCheck`). Cutting it means splitting that modal into "export to a file" and leaving
the rest out, not hiding a button - so it is a change with its own build and its own
frames, not a line to slip in beside another one.

## Found, needs a decision or removal
- **Share / publish a cluster.** `oneclient_core/src/sharing/http.rs` uploads the cluster
  to Polyfrost's instances API, and the code it hands out is a link on
  `polyfrost.org/share/` (`SHARE_LINK_BASE`). Without their backend the upload fails and
  the link resolves on their site, so this is a dead button for our users. Either the
  share UI comes out, or it stays only if we run our own store - which is a backend and a
  cost, so my recommendation is removal until then.
- **Cloud clusters** (`cloud` in their CLI, `oneclient_polyplus`) - same backend, same
  conclusion.
- **Community translations** are fetched from `translations.r2.polyfrost.org`. That works
  today, but it is their CDN and their locale list has no Arabic. Arabic will be bundled
  in the app; whether the other locales keep coming from their CDN or get bundled too is
  a decision for later, and nothing breaks either way.


## Found and fixed, second pass (legal text and support links)
- **The terms a player accepts** were fetched from Polyfrost's server
  (`data-v2.polyfrost.org/oneclient/tos.json`), so the app showed their legal document
  under our name, and the document could change or vanish without us. The terms and the
  privacy note are now bundled inside the program (`oneclient_core/assets/terms.json`,
  same text in docs/TERMS.md and docs/PRIVACY.md) and the "read it online" links point
  there.
- **Crash reports** had Polyfrost's Sentry DSN compiled in, so our players' crashes would
  have gone to their project. The default address is now empty and reporting stays off
  until a build sets its own.
- **Crash dialog** promised "Ask us on Discord" with `discord.gg/polyfrost`. Now it offers
  our issues page, and the wording says GitHub.
- **macOS report item** pointed at `github.com/Polyfrost/AClinte`, which does not exist
  (the rebrand had rewritten their org name too). Now our issues page.
- **First-party link list** (`link_confirm.rs`) trusted any polyfrost.org host; it now
  trusts our repository and nothing else.
- **Runtime-mismatch notice** told players to report to `discord.gg/polyfrost`; it points
  at our issues page.

## Found, needs a decision or removal (second pass)
- **Wardrobe cosmetics.** `view/app/wardrobe/page.rs` reads the player's cosmetics from
  Polyfrost's Plus subscription (`use_plus_cosmetics`, `PLUS_BACKEND_URL`). For our users
  that section is empty or an error. The skin part of the page uses Mojang's own API and
  works, so my recommendation is: keep the page, remove the cosmetics section.
- **Settings > APIs** (`view/app/settings/apis.rs`) lets the player point the launcher at a
  different metadata server and paste API keys. That is an upstream developer page, not
  something a player of ours should meet; my recommendation is removal.
- **Version metadata, the mod warning list and the news feed** all come from
  `data-v2.polyfrost.org` and `meta.polyfrost.org`. They work today. If they stop, the
  version picker and the warnings lose their extra data, but installing and launching do
  not depend on them. Worth replacing with our own copies when there is time.


## Removed in the nav or the flow (third pass)
- **Wardrobe** is out of the nav. Without a Microsoft account it is one grey line on an
  empty page, and its cosmetics section needs Polyfrost's Plus service. The route stays in
  the code so nothing breaks, and the skin editor comes back next to the account it changes
  once its path has been driven with a signed-in account.
- **Dropping a skin file** used to open that page. It now does nothing, which is honest:
  the page could not act on the file.
- **Settings > APIs** is out of the settings nav: it points the launcher at someone else's
  metadata server and asks for provider keys.
- **The command line** printed hints that said `oneclient` while the binary is AClinte's,
  so a copied command did not exist. The binary is `aclinte` and every hint matches it,
  including the fixes the crash assistant suggests.


## Fourth pass: links that pointed at a repository that does not exist
- **Changelog and the updater** fetched `github.com/Polyfrost/AClinte`, a repository that
  does not exist: the rebrand had rewritten their project name inside their organisation.
  Both point at our repository now.
- **The in-app updater** verifies releases with the upstream project's signing key, so it
  could never verify a release of ours. It is off until a release is signed with a key of
  ours; there is nothing to update from before that.
- **Discord presence** was on by default and reports through the upstream project's Discord
  application, so a player would show somebody else's app on their profile. Off by default,
  and it stays a switch for when AClinte has its own.


## The list, as it stands: everything that still leaves our project

What it is | Where it goes | What happens without it | Decision
---|---|---|---
Version metadata (the list the Versions screen and the version picker read) | `meta.polyfrost.org` | Installing and launching still work; the curated list and its art do not | Keep for now, replace with our own copy of Mojang's list when there is time
News, warning list, chat metadata | `data-v2.polyfrost.org` | Nothing breaks; those extras are empty | Replace or drop later
Bundles (SkyBlock and the rest) | `data-v2.polyfrost.org` | Nothing: the first run no longer uses them, and New instance does not need them | Candidate for removal
Community translations | `translations.r2.polyfrost.org` | English is bundled and unaffected; other locales stop updating | Bundle the ones we ship, when we ship them
Share a cluster / cloud clusters | their instances API and `polyfrost.org/share` | The upload fails and the link resolves on their site | Remove, recommended
Plus cosmetics (the Wardrobe section) | `plus.polyfrost.org` | Empty section | Wardrobe is out of the nav already; the section goes with it
Crash remedy data | `github.com/Polyfrost/CrashData` | The crash assistant still explains the crash, without the known-fix list | Public data; mirror it when the crash assistant gets its own pass
Discord presence | their Discord application | Nothing: it is off by default now | Ours when AClinte has its own application
Service status indicator | `status.polyfrost.org` | Nothing: it watches a service of theirs | Remove in the next pass
Terms and privacy | were theirs, now bundled | - | Done, ours
Sentry crash reporting | was their project | - | Done, off unless a build sets its own
Changelog and updater | were a repository that does not exist | - | Done: ours, updater off until we sign a release
Help, report, crash dialog links | were their Discord and their tracker | - | Done: ours


## Seen in frames, not yet fixed
- **The notification bell shows a count while the panel is empty.** In one frame the bell
  carries a red "1" and the panel it opens says "No notifications". One of the two is lying,
  and a player who opens it to find nothing stops trusting the badge.
- **"Clear all" in that panel** is offered when there is nothing to clear. It should be
  absent or disabled while the list is empty.
- **Optional Iris prompt at launch.** Bundle metadata offers Iris as an optional mod, so the
  launcher asks before adding it. On a first launch that is a question nobody asked for; it
  declined itself in the headless run. It goes with the rest of the bundle leftovers.

## Still to walk
Home, Clusters, Cluster (each tab), Browser, Settings (each section), Stats, Wardrobe,
Chat, Console. For each: every control, what it does now, and what it should do.
