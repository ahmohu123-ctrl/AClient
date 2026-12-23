package dev.aclient.mod;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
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
        return Minecraft.getInstance().getFps();
    }

    /** The local player's latency in milliseconds, or -1 when there is no connection. */
    public static int ping() {
        Minecraft client = Minecraft.getInstance();
        ClientPacketListener connection = client.getConnection();
        if (connection == null || client.player == null) {
            return -1;
        }
        PlayerInfo info = connection.getPlayerInfo(client.player.getUUID());
        return info == null ? -1 : info.getLatency();
    }
}
