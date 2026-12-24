# Capturing the title screen

AClient draws its own title screen. The pause card is photographed on every build and is
signed off; the title screen has never produced a frame. This note records the six
methods that failed, why each failed, and the seventh that has not been tried yet.

The six are reconstructed from the workflow's own history, commit by commit, because the
original list lived in conversation and was never written down. Each line below names
what the build actually did and the commit that shows it.

## The six that failed

1. **Photograph the window as soon as it appears** (`b97bb8a`). The frame is black. The
   window handle exists before the game has drawn anything into it, so the capture is of
   an empty surface.
2. **Wait a fixed time, then photograph.** Still black, or a half-drawn frame. A clock
   says nothing about whether the game has drawn; the runner's timing moves by tens of
   seconds between runs.
3. **Wait for the game's own log, then photograph** (`441b80c`). The wait itself is
   sound, and it is what the pause card uses today, but the title screen writes nothing
   to the log. There is no line to wait for, so the wait falls through to whatever line
   comes next, which is the world loading.
4. **Click into the window to focus it, then photograph** (`cfea272`). The click landed
   on a window that was still resizing, did nothing, and the keys that followed went
   nowhere; the picture was of the desktop behind it.
5. **Maximise and photograph the whole working area** (`bfcb47d`). The game is a child
   window, and neighbouring windows bled into the frame, so the picture was not the game.
6. **Drive keys and photograph between presses** (`e662aed`, `2aa40bf`, `f225c64`). The
   first press leaves the title screen before the shot is taken, and on a first run a
   welcome prompt sits in front of the title, so the frame shows the prompt or the world.

The pattern behind all six: at startup the window is either unmapped, black, unfocused
or about to be left, and there is no event from the game to key off.

## Method seven: quit back to the title inside a session that already captures

Take the process that already photographs the pause card successfully, and use it.

1. Boot as the build does now, join a world, and confirm from the log that the world is up.
2. Open the pause card, close it, and open it again so its selection starts at Resume.
3. Step down seven times to Disconnect and press Enter. That row returns the client to
   the title screen from inside the same process.
4. Wait for the world's shutdown in the game's own log, then photograph the same window
   with the same hook that just worked for the pause card.

This removes what defeated all six: the window is already mapped, focused, and proven to
capture in this process, and the game is already drawing frames. The one new risk is
that the client is still tearing the world down when the shot is taken, which the log
line settles.

Status: implemented in the workflow; the first run did not reach the title. The frame was
the world, first person, hotbar and hearts, because the walk down the card used the arrow
keys and this screen steps its selection with Tab: the card reads GLFW key 258, which is
Tab, so seven arrow presses did nothing and Enter activated Resume, closing the card and
putting the player back in the world. The step now sends seven tabs and repeats the walk
once if the game's log does not show the world shutting down.
