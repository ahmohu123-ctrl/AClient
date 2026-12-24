package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.LightmapTextureManager;

/**
 * The dynamic lighting cache behind the optimizer's fourth row.
 *
 * The game rebuilds its lightmap every frame: a 16 by 16 texture that turns a block
 * light level and a sky light level into a colour. That work only changes when the
 * inputs to it change - the time of day, the rain and thunder gradient, and the gamma
 * setting - so the texture can be kept and the rebuild skipped. Every skip is counted,
 * so the panel shows a number read from this class rather than a claim.
 *
 * The key is not the whole of what vanilla reads, so the texture is rebuilt at least
 * twice a second anyway: a night vision potion, which the key does not name, is picked
 * up by that rebuild instead of leaving the lightmap stale.
 */
public final class AClientLightCache {
    private static final long REBUILD_AFTER_NANOS = 500_000_000L;

    private static boolean enabled = false;
    private static long lastKey = 0L;
    private static long lastRebuildAt = 0L;
    private static long skipped = 0L;
    private static long rebuilt = 0L;

    private AClientLightCache() {
    }

    public static boolean enabled() {
        return enabled;
    }

    public static void setEnabled(boolean value) {
        enabled = value;
        lastKey = 0L;
        lastRebuildAt = 0L;
    }

    public static long skipped() {
        return skipped;
    }

    public static long rebuilt() {
        return rebuilt;
    }

    /** True when the lightmap can keep the texture it already has this frame. */
    public static boolean reuse(LightmapTextureManager manager, float delta) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (!enabled || client.world == null) {
            lastKey = 0L;
            rebuilt++;
            return false;
        }
        long now = System.nanoTime();
        long key = key(client, delta);
        boolean stale = now - lastRebuildAt > REBUILD_AFTER_NANOS;
        if (key == lastKey && !stale) {
            skipped++;
            return true;
        }
        lastKey = key;
        lastRebuildAt = now;
        rebuilt++;
        return false;
    }

    private static long key(MinecraftClient client, float delta) {
        long key = System.identityHashCode(client.world);
        key = key * 31L + client.world.getTimeOfDay() / 20L;
        key = key * 31L + Math.round(client.world.getRainGradient(delta) * 8f);
        key = key * 31L + Math.round(client.world.getThunderGradient(delta) * 8f);
        key = key * 31L + Math.round(client.options.getGamma().getValue().floatValue() * 100f);
        return key;
    }
}
