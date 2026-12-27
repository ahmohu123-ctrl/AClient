# The first run: what a new player should meet

The inherited wizard has ten steps before a player can press Play: welcome, where to keep
the game, the terms, importing from another launcher, language, account, a bundle picker,
the bundle list, look-and-feel, and a summary. That is a tour of the launcher's features,
not a way into a world.

The promise is the opposite: open it, and you are close to playing. So the first run
should be three decisions and one wait.

## What stays in the first run

1. **Welcome, then straight to the account.** A Microsoft sign-in or an offline name. This
   is the one thing that cannot be guessed.
2. **The terms**, one screen, with the text inside the program. It is already written and
   it says plainly that you need to own the game.
3. **A single "Get started" button** that does the rest: pick a Minecraft version that
   suits the machine, install it, add the performance mods that fit, and land on Home with
   one Play button.

## What moves out of the first run

- **Where to keep the game.** Keep the default; offer the folder in Settings. A player who
  needs it will find it, and a OneDrive warning only appears when it is actually a problem.
- **Importing from another launcher.** Offer it after the first launch, on Home, as a card
  that says what it found. Importing is valuable; asking before the player has seen the
  launcher is not.
- **Language.** English is the default and the only verified language. It stays in Settings
  until Arabic is finished and photographed.
- **Look and feel.** Defaults are good; Settings has the page.
- **Bundle picker and bundle list.** These are Polyfrost's bundles from their server. They
  are replaced by the performance setup below, which is ours and needs no server.

## The performance setup

On the first start, after the game files are in place: detect the machine (memory, CPU,
GPU vendor), then install the mods that fit - Sodium, Lithium, FerriteCore, Krypton,
ImmediatelyFast on Fabric - and set a memory figure the machine can carry. Show it as a
list on Home: what was installed, why, and one button to undo the whole thing.

Nothing is hidden: the list is the proof, and undo is the escape hatch. A machine that
cannot take a mod gets fewer of them, and the list says so.

## What "done" looks like

A person who has never used a launcher: opens AClinte, signs in or types a name, presses
one button, waits, and is in a world. No step asks them what a bundle is.

## What that means in the code

The wizard is a chain of routes in `routes.rs`. The cut, concretely:

| Route | Now | After |
|---|---|---|
| `/onboarding` | welcome | keep, one sentence and one button |
| `/onboarding/location` | where to keep the game | drop from the chain, Settings keeps the page |
| `/onboarding/terms` | terms, bundled | keep, one screen |
| `/onboarding/migration` | import from another launcher | drop from the chain, offered on Home after the first launch |
| `/onboarding/language` | language | drop from the chain, English is the only verified language |
| `/onboarding/account` | Microsoft sign-in or offline name | keep, both paths, offline needs only a name |
| `/onboarding/bundle-picker` | pick bundles from Polyfrost's catalogue | drop, the performance set replaces it |
| `/onboarding/bundles` | review the bundle files | drop with it |
| `/onboarding/preferences` | theme, style, motion | drop from the chain, Settings has the page |
| `/onboarding/summary` | a summary of the choices | replace with one button that starts the install |

The cluster and its performance mods come from `setup` (`ensure_from_versions` plus
`install_performance_set`), which already makes one cluster on the newest version with
Fabric and installs Sodium, Lithium, FerriteCore, Krypton and ImmediatelyFast into it. The
wizard's job is to collect the name and the terms, then hand over to that.

Routes are kept, not deleted, where Settings already has a page: dropping them from the
chain costs nothing and leaves the page reachable.
