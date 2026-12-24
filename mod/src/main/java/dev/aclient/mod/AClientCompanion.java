package dev.aclient.mod;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.gui.screen.TitleScreen;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * The companion mod: what makes AClient's own overlay possible inside Minecraft.
 *
 * The launcher cannot draw inside the game's window, so the overlay lives here and
 * measures everything it shows from the running game itself. It never needs the
 * launcher to be running: the panels draw, the frame rate is the game's own, and the
 * ping is the connection's own. Anything that would need the launcher is simply not
 * shown when the launcher is not there.
 */
public final class AClientCompanion implements ClientModInitializer {
    /** The version the launcher looks for when it reports what is installed. */
    public static final String VERSION = "0.1.0";

    /**
     * A marker file in the game's run folder asks the client to leave the world and stand
     * on the title screen. It exists so the title screen can be photographed by the same
     * process that already photographs the pause card without walking a menu with
     * simulated keystrokes: the call is the one the Disconnect row ends in, made from the
     * client's own tick. The marker is removed once it has been acted on, so the file can
     * only ever ask once.
     */
    private static final String QUIT_MARKER = "aclient-quit-to-title.marker";

    @Override
    public void onInitializeClient() {
        AClientHud.log("AClient companion " + VERSION + " loaded");
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.world == null || client.currentScreen != null) return;
            Path marker = client.runDirectory.toPath().resolve(QUIT_MARKER);
            if (!Files.exists(marker)) return;
            try {
                Files.deleteIfExists(marker);
            } catch (Exception ignored) {
                // The marker is a request, not state: if it cannot be removed it is
                // ignored rather than acted on twice.
                return;
            }
            AClientHud.log("AClient leaving the world to the title screen on the marker");
            client.disconnect(new TitleScreen(), false);
        });
    }
}
