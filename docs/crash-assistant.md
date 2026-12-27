# The crash assistant, what exists and what it needs

## What is already there

The launcher already builds a real assistant for a crashed game, in
`components/crash_dialog`: a header with the crash's own title, a subtitle saying what kind
of failure it was, a card with the cause, a card naming the suspects (the mods involved), an
excerpt of the crash text, and a list of fixes with the command that performs each one.

The fixes come from `CrashRemedy` in `oneclient_events`: disable a mod, add a missing mod,
verify the files, raise the memory, open the Java settings, open the mods, show the log,
upload the log. Every one of them is a real action the launcher can perform or a real
command it can run, which is why the strings were worth fixing: they told people to run
`oneclient ...`, and the binary is `aclinte`.

## What it needs before it is ours

1. **The known-crash data is Polyfrost's.** `CRASH_DATA_URL` reads their CrashData
   repository. It is public data and it works, but it is another project's file. Mirroring
   it into our repository, or reading it from a URL we control, is a small change and makes
   the assistant independent.
2. **It has never been seen in a real crash.** The CI runner has no GPU, so the game starts
   and exits before anything can crash in a way worth explaining. The proof needs either a
   forced failure the launcher recognises (a deliberately broken mod is the obvious one) or
   a machine with a graphics card.
3. **The Discord block is now an issues block.** The wording and the link changed; the
   layout constant is still called `DISCORD_H`, which is harmless but should be renamed
   when someone is next in the file.

## What it should say, in our words

A crash is the moment a player is most likely to give up, so the dialog should lead with
what happened in plain language, then the one action most likely to fix it, then the rest.
The mods involved should be named, and the way to turn one off should be a button, not a
command to type. Nothing in it should ask the player to understand a stack trace.
