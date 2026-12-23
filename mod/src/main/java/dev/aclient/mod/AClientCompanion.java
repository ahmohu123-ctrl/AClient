package dev.aclient.mod;

import net.fabricmc.api.ClientModInitializer;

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

    @Override
    public void onInitializeClient() {
        AClientHud.log("AClient companion " + VERSION + " loaded");
    }
}
