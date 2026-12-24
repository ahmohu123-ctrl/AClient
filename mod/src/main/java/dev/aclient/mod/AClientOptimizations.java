package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.Entity;

/**
 * The optimizer's real mechanisms, all measured rather than claimed.
 *
 * Entity culling skips entities past the cull distance that the game would otherwise
 * draw, and counts them. The weather limiter skips the rain and snow render pass and
 * counts the frames it skipped. The collector runs a collection and reports the heap
 * the JVM itself reports before and after.
 */
public final class AClientOptimizations {
    /** Past this many blocks an entity is not drawn while culling is on. */
    private static final double CULL_DISTANCE = 48.0;

    private static boolean entityCulling = false;
    private static boolean weatherLimiter = false;
    private static long culled = 0L;
    private static long weatherFrames = 0L;
    private static String collection = "";

    private AClientOptimizations() {
    }

    public static boolean entityCulling() {
        return entityCulling;
    }

    public static void setEntityCulling(boolean value) {
        entityCulling = value;
        if (!value) {
            culled = 0L;
        }
    }

    public static long culled() {
        return culled;
    }

    /** True when this entity is past the cull distance and should not be drawn. */
    public static boolean skipEntity(Entity entity, double x, double y, double z) {
        if (!entityCulling) {
            return false;
        }
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || entity == client.player) {
            return false;
        }
        if (x * x + y * y + z * z > CULL_DISTANCE * CULL_DISTANCE) {
            culled++;
            return true;
        }
        return false;
    }

    public static boolean weatherLimiter() {
        return weatherLimiter;
    }

    public static void setWeatherLimiter(boolean value) {
        weatherLimiter = value;
        if (!value) {
            weatherFrames = 0L;
        }
    }

    public static long weatherFrames() {
        return weatherFrames;
    }

    /** True when the rain and snow pass should be skipped this frame. */
    public static boolean skipWeather() {
        if (!weatherLimiter) {
            return false;
        }
        weatherFrames++;
        return true;
    }

    /** Run the collector and report what the JVM says the heap did. */
    public static String collect() {
        Runtime runtime = Runtime.getRuntime();
        long before = runtime.totalMemory() - runtime.freeMemory();
        System.gc();
        long after = runtime.totalMemory() - runtime.freeMemory();
        long freedMb = Math.max(0L, before - after) / (1024L * 1024L);
        collection = freedMb + " MB freed";
        AClientHud.log("AClient optimizer: heap " + before / (1024L * 1024L) + " MB -> "
                + after / (1024L * 1024L) + " MB, " + collection);
        return collection;
    }

    public static String collection() {
        return collection;
    }
}
