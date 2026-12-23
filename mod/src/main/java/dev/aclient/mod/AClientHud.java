package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.client.network.PlayerListEntry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The numbers the overlay shows, read from the game every frame it draws.
 *
 * Nothing here is estimated or painted: the frame rate is the one the game reports,
 * the ping is the latency the connection reports for the local player, and when there
 * is no connection the ping says so instead of showing a zero.
 */
public final class AClientHud {
    private static final Logger LOG = LoggerFactory.getLogger("aclient-companion");

    private AClientHud() {
    }

    static void log(String message) {
        LOG.info(message);
    }

    /** The game's own frame rate, as the debug screen shows it. */
    public static int fps() {
        return MinecraftClient.getInstance().getCurrentFps();
    }

    /** The local player's latency in milliseconds, or -1 when there is no connection. */
    public static int ping() {
        MinecraftClient client = MinecraftClient.getInstance();
        ClientPlayNetworkHandler handler = client.getNetworkHandler();
        if (handler == null || client.player == null) {
            return -1;
        }
        PlayerListEntry entry = handler.getPlayerListEntry(client.player.getUuid());
        return entry == null ? -1 : entry.getLatency();
    }
}
