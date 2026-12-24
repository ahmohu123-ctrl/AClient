# Capturing the title screen

AClient draws its own title screen. The pause card is photographed on every build and
has been accepted; the title screen has never produced a frame. This note records what
the build actually does, what has been tried, and the next method to run.

An honest note first: the earlier list of six methods was described in conversation but
was never written into the repository, so the six are not recoverable from the code.
What follows is what the workflow does today and what is provably new, not a
reconstruction of that list.

## How a capture works today

The screenshot is taken from outside the game. The workflow drives the game with keys,
but it decides when to act from the game's own log rather than from a timer:

1. Wait for the game window, then focus it and give it time to finish loading.
2. Read the instance the game actually opened, and watch its `logs/latest.log`.
3. Wait for the title screen's own log lines, then send Tab and Enter until the log says
   the world is loading (`Preparing spawn area: 100%`, `Started serving on`, or
   `Loaded N advancements`).
4. Once the world is up, send Escape and wait for the companion mod's own log line for
   the pause menu, then photograph the window.

So the only screen the current path ever photographs is the pause card, and
`aclient-title-check.png` is in fact a picture of a loaded world taken after that point,
not of the title screen. Nothing in the workflow returns to the title.

## Why booting straight to the title has not worked

At startup the game window exists before the title screen has drawn. A capture taken in
that window is black, a capture taken too late is a picture of a world, and between the
two there is no event to key off, because the title screen itself does not write a line
to the log the way the pause menu does. Waiting longer only moves the problem.

## Method seven: quit back to the title inside a session that already captures

Take the process that already photographs the pause card successfully, and use it:

1. Boot as the build does now, join a world, and confirm the world is up from the log.
2. Open the pause menu, and trigger Save and Quit to Title instead of photographing.
3. Wait for the log to say the world has been saved and the client is back on the title
   screen.
4. Photograph the same window with the same hook that just worked for the pause card.

This removes the two things that defeated every startup attempt: the window is already
mapped, focused and proven to capture in this process, and the game is already drawing
frames, so there is no startup window to hit. The only new risk is that the client may
still be tearing the world down when the shot is taken, which the log line settles.

Status: not yet run. It is the next attempt after the pause card is signed off.
