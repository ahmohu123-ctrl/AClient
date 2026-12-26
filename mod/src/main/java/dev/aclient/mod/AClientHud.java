package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.client.network.PlayerListEntry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.List;

/**
 * The overlay drawn over the game: the frame rate and the latency at the top left, and
 * the key hints at the top right, in the shapes his reference shows.
 *
 * Nothing here is estimated or painted: the frame rate is the one the game reports, the
 * ping is the latency the connection reports for the local player, and every key cap is
 * the game's own key binding lit while that key is really held. When there is no
 * connection the ping says so instead of showing a zero.
 *
 * Each element keeps its own switch, its own scale and its own place, all of it written
 * to the companion's settings file, so the overlay comes back as the player left it.
 */
public final class AClientHud {
    private static final Logger LOG = LoggerFactory.getLogger("aclient-companion");

    public static final int FPS = 0;
    public static final int PING = 1;
    public static final int KEYS = 2;

    /** A cap's side, in GUI pixels, at scale 1. His reference's caps at 100%. */
    private static final int CAP = 12;
    private static final int GAP = 3;
    private static final int PILL_H = 14;

    private static final int INK = 0xFFE8EEF6;
    private static final int VALUE = 0xFFB9F2FF;
    private static final int PILL = 0xC80B0F14;
    private static final int CAP_FILL = 0xD2101720;
    private static final int CAP_EDGE = 0x33FFFFFF;
    private static final int LIT = 0xFF3AD9EC;
    private static final int GOOD = 0xFF3CE58B;
    private static final int WARN = 0xFFE0B75B;
    private static final int BAD = 0xFFE0576B;

    /** Where an element was drawn, so a click can find it and the editor can match it. */
    public static final class Box {
        public final int element;
        public final int x;
        public final int y;
        public final int w;
        public final int h;

        Box(int element, int x, int y, int w, int h) {
            this.element = element;
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
        }

        public boolean inside(double px, double py) {
            return px >= x && px < x + w && py >= y && py < y + h;
        }
    }

    private static final List<Box> drawn = new ArrayList<>();
    private static boolean attackWasDown;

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

    /** Whether this stay in the world has already written its layout to the log. */
    private static boolean reported = false;

    public static String name(int element) {
        return element == FPS ? "FPS" : element == PING ? "PING" : "KEYS";
    }

    /** The boxes drawn by the last frame, in GUI pixels. */
    public static List<Box> boxes() {
        return drawn;
    }

    /**
     * The overlay, drawn after the game's own HUD every frame it draws one. A screen of
     * any kind hides it: the overlay belongs to the world, not to a menu.
     */
    public static void overlay(DrawContext context) {
        MinecraftClient client = MinecraftClient.getInstance();
        drawn.clear();
        if (client.world == null || client.player == null || client.options.hudHidden) {
            return;
        }
        if (client.currentScreen != null) {
            attackWasDown = false;
            reported = false;
            return;
        }
        int width = client.getWindow().getScaledWidth();
        boolean report = !reported;
        reported = true;
        for (int element = 0; element < 3; element++) {
            if (!AClientConfig.hudOn(element)) {
                continue;
            }
            int[] size = size(element, client.textRenderer);
            int x = AClientConfig.hudX(element);
            if (AClientConfig.hudRight(element)) {
                x = width - size[0] - x;
            }
            int y = AClientConfig.hudY(element);
            draw(context, client.textRenderer, element, x, y, false);
            drawn.add(new Box(element, x, y, size[0], size[1]));
            if (report) {
                log("HUD " + name(element) + " at " + x + "," + y + " size " + size[0] + "x" + size[1]
                        + " scale " + AClientConfig.hudScale(element) + " on canvas " + width + "x"
                        + client.getWindow().getScaledHeight() + " gui scale " + client.getWindow().getScaleFactor());
            }
        }
        // A click on any part of the overlay opens its own settings, which is how the
        // player reaches them from inside the game rather than from a menu.
        double mouseX = guiX(client);
        double mouseY = guiY(client);
        boolean attack = client.options.attackKey.isPressed();
        if (attack && !attackWasDown) {
            for (Box box : drawn) {
                if (box.inside(mouseX, mouseY)) {
                    AClientHud.log("HUD settings opened from element " + box.element);
                    client.setScreen(new AClientHudScreen(null));
                    break;
                }
            }
        }
        attackWasDown = attack;
    }

    public static double guiX(MinecraftClient client) {
        return client.mouse.getX() * client.getWindow().getScaledWidth() / (double) client.getWindow().getWidth();
    }

    public static double guiY(MinecraftClient client) {
        return client.mouse.getY() * client.getWindow().getScaledHeight() / (double) client.getWindow().getHeight();
    }

    /** An element's size in GUI pixels at its own scale. */
    public static int[] size(int element, TextRenderer renderer) {
        float scale = AClientConfig.hudScale(element);
        if (element == KEYS) {
            int w = 4 * CAP + 3 * GAP;
            int h = 4 * (CAP + GAP) + GAP;
            return new int[]{Math.round(w * scale), Math.round(h * scale)};
        }
        String label = element == FPS ? "FPS: " + fps() : pingLabel();
        int w = renderer.getWidth(label) + 12;
        if (element == PING) {
            w += 14;
        }
        return new int[]{Math.round(w * scale), Math.round(PILL_H * scale)};
    }

    private static String pingLabel() {
        int ping = ping();
        return ping < 0 ? "PING: -" : "PING: " + ping + " ms";
    }

    /**
     * One element at a place, in GUI pixels. The scale is applied by drawing the element
     * into a matrix scaled about its own corner, so a bigger overlay stays the same
     * shape rather than a stretched one.
     */
    public static void draw(DrawContext context, TextRenderer renderer, int element, int x, int y, boolean editing) {
        float scale = AClientConfig.hudScale(element);
        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.translate(x, y);
        matrices.scale(scale, scale);
        if (element == FPS) {
            pill(context, renderer, "FPS:", Integer.toString(fps()), 0, 0, false);
        } else if (element == PING) {
            int ping = ping();
            pill(context, renderer, "PING:", ping < 0 ? "-" : ping + " ms", 0, 0, true);
        } else {
            keys(context, renderer, 0, 0);
        }
        matrices.popMatrix();
        // The editor draws a box around what it can drag - except the key panel, which
        // has no frame at all, and the ping, which carries its own.
        if (editing && element != KEYS && element != PING) {
            int[] size = size(element, renderer);
            AClientStyle.roundedBorder(context, x - 1, y - 1, size[0] + 2, size[1] + 2, 5, AClientStyle.ACCENT);
        }
    }

    /** A dark rounded pill: the label in white, the value in the accent, bars on the right. */
    private static void pill(DrawContext context, TextRenderer renderer, String label, String value, int x, int y, boolean bars) {
        String text = label + " " + value;
        int w = renderer.getWidth(text) + 12 + (bars ? 14 : 0);
        AClientStyle.rounded(context, x, y, w, PILL_H, 4, PILL);
        // The ping pill keeps its own frame, his correction: the accent outline he saw on
        // it stays on it, in the world as in the editor. The frame-rate pill has none.
        if (bars) {
            AClientStyle.roundedBorder(context, x, y, w, PILL_H, 4, AClientStyle.ACCENT);
        }
        context.drawText(renderer, label, x + 6, y + 3, INK, false);
        int labelW = renderer.getWidth(label);
        context.drawText(renderer, value, x + 6 + labelW + 3, y + 3, bars ? pingColour(ping()) : VALUE, false);
        if (bars) {
            bars(context, x + w - 12, y + 4, ping());
        }
    }

    private static int pingColour(int ping) {
        if (ping < 0) {
            return AClientStyle.MUTED;
        }
        if (ping < 80) {
            return GOOD;
        }
        return ping < 200 ? WARN : BAD;
    }

    /** Four bars, as many lit as the latency deserves. */
    private static void bars(DrawContext context, int x, int y, int ping) {
        int lit = ping < 0 ? 0 : ping < 60 ? 4 : ping < 120 ? 3 : ping < 250 ? 2 : 1;
        int colour = pingColour(ping);
        for (int i = 0; i < 4; i++) {
            int height = 2 + i * 2;
            int bx = x + i * 3;
            context.fill(bx, y + (7 - height), bx + 2, y + 7, i < lit ? colour : 0x44FFFFFF);
        }
    }

    /** The key hints: W over A S D, then the jump bar, then the two mouse buttons. */
    private static void keys(DrawContext context, TextRenderer renderer, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        int w = 4 * CAP + 3 * GAP;
        // No frame around the panel: his correction, 26 Dec 23:12. The keys sit on the
        // world with their own frames, and nothing is drawn behind them as a group.

        cap(context, renderer, x + (w - CAP) / 2, y + GAP, CAP, "W", client.options.forwardKey.isPressed());
        int rowY = y + GAP + CAP + GAP;
        cap(context, renderer, x + GAP, rowY, CAP, "A", client.options.leftKey.isPressed());
        cap(context, renderer, x + GAP + CAP + GAP, rowY, CAP, "S", client.options.backKey.isPressed());
        cap(context, renderer, x + GAP + 2 * (CAP + GAP), rowY, CAP, "D", client.options.rightKey.isPressed());

        int wide = 3 * CAP + 2 * GAP;
        int wideY = rowY + CAP + GAP;
        cap(context, renderer, x + (w - wide) / 2, wideY, wide, "SPACE", client.options.jumpKey.isPressed());

        int mouseY = wideY + CAP + GAP;
        int half = (w - 3 * GAP) / 2;
        cap(context, renderer, x + GAP, mouseY, half, "LMB", client.options.attackKey.isPressed());
        cap(context, renderer, x + GAP + half + GAP, mouseY, half, "RMB", client.options.useKey.isPressed());

        // The thin bar his reference ends on: the sneak key, wide and shallow.
        int barY = mouseY + CAP + GAP;
        int barH = 3;
        boolean sneaking = client.options.sneakKey.isPressed();
        AClientStyle.rounded(context, x + GAP, barY, w - 2 * GAP, barH, 1, sneaking ? LIT : 0x55FFFFFF);
    }

    private static void cap(DrawContext context, TextRenderer renderer, int x, int y, int w, String label, boolean down) {
        AClientStyle.rounded(context, x, y, w, CAP, 3, down ? LIT : CAP_FILL);
        if (!down) {
            AClientStyle.roundedBorder(context, x, y, w, CAP, 3, CAP_EDGE);
        }
        int textW = renderer.getWidth(label);
        context.drawText(renderer, label, x + (w - textW) / 2, y + (CAP - 8) / 2 + 1, down ? 0xFF06222B : INK, false);
    }

    /**
     * The readout on AClient's own panels: the same two numbers, on the screens AClient
     * draws itself. The overlay in the world is the one above.
     */
    public static void readout(DrawContext context, TextRenderer renderer) {
        if (!AClientConfig.readout()) {
            return;
        }
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.options.hudHidden) {
            return;
        }
        String fps = "FPS: " + fps();
        int ping = ping();
        String latency = ping < 0 ? "Ping: -" : "Ping: " + ping + "ms";
        int width = Math.max(renderer.getWidth(fps), renderer.getWidth(latency)) + 12;
        context.fill(6, 6, 6 + width, 36, 0xB0000000);
        context.drawText(renderer, fps, 12, 11, 0xFFE8F6FF, false);
        context.drawText(renderer, latency, 12, 23, 0xFF9FD8FF, false);
    }
}
