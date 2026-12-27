# What AClinte installs without asking

The first run creates one cluster on the newest Minecraft version with Fabric and puts the
jars below into it. Nobody is asked about them: a player who has never played here cannot
judge a mod list, and the launcher's whole promise is that it decides this for them.

Every jar is here for one reason, and each reason fits in a sentence. If a jar cannot be
explained in a sentence, it does not belong in someone's game.

The catalogue AClinte reads marks forty-four jars as its performance set for 26.4.1. Most of
them are not performance, and several belong to another project's platform. This list is ours:
it is what `PERFORMANCE_PROJECTS` in `packages/oneclient_core/src/clusters/bundle_setup.rs`
holds, and a jar that is not on it is never selected automatically.

## In the box (12)

| Modrinth project | Jar | Why it is here |
| --- | --- | --- |
| `AANobbMI` | Sodium | A new renderer. The single biggest frame rate gain. |
| `PtjYWJkn` | Sodium Extra | More of the same renderer settings, on top of Sodium. |
| `gvQqBUqZ` | Lithium | Faster game logic. It does not change what the game does. |
| `uXXizFIs` | FerriteCore | Less memory for the same world. |
| `5ZwdcRci` | ImmediatelyFast | Faster drawing of screens, text and particles. |
| `NNAgCjsB` | EntityCulling | Skips drawing entities hidden behind blocks. |
| `TjSm1wrD` | ModernFix | Faster startup, less memory. |
| `ayPU0OHc` | Structure Layout Optimizer | Reuses structure layouts instead of rebuilding them. |
| `RSeLon5O` | Particle Core | Cheaper particles. |
| `OsnvQwPM` | Faster Shadow Mapper | Cheaper shadow pass under Sodium. |
| `zvNzKfGF` | Async Logger | Keeps log writing off the game thread. |
| `P7dR8mSH` | Fabric API | The library most of the above cannot start without. |

## Left out, and why

- **OneConfig, Polyplus, Polycompose, Polydium** - another project's platform and its
  dependencies. They are not performance and they are not ours.
- **Iris** - a shader loader. Shaders are a choice, not an optimisation. It can be offered
  once, in Home, after the first launch.
- **c2me, ScalableLux** - they change chunk generation and the lighting engine. Both can touch
  the shape of a world, and one is still an alpha. His worlds are the thing we promised not to
  touch, so they stay out until we have tested them ourselves.
- **VMP, ServerCore** - server-side threading. Nothing a single player needs on the first run.
- **Debugify** - bug fixes, not speed.
- **FastServerPings, quick-pack, cull-fewer-leaves, modmenu, Tekst, gla, sciophobia** - HUD,
  resource pack, menu and UI extras. None of them make the game faster, and two of them need
  a config library that only exists to serve a config UI.
- **Gnetum, Ixeris, obe, Slipstream, WindowsPriorityBoost** - we have not established what they
  do well enough to put them in a stranger's game.
- **cloth-config, yet_another_config_lib, fzzy_config, zconfig, ResourcefulConfig,
  placeholder-api, collective, fabric-language-kotlin** - config libraries and helper
  libraries. If a kept jar turns out to need one, it gets added here with the reason.
