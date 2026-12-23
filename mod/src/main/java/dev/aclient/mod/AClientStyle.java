package dev.aclient.mod;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

/**
 * The shapes AClient's panels are drawn from: rounded cards, thin borders, gradients
 * and the small marks. Kept in one place so every panel looks like the same product.
 */
public final class AClientStyle {
    public static final int TEXT = 0xFFEAF3FF;
    public static final int MUTED = 0xFF8FA6C4;
    public static final int CARD = 0xF2101A2B;
    public static final int ROW = 0xFF182437;
    public static final int ROW_HOT = 0xFF22344E;
    public static final int EDGE = 0xFF243549;
    public static final int CYAN = 0xFF35E3F0;
    public static final int PURPLE = 0xFF8B5CFF;
    public static final int GREEN = 0xFF3CE58B;
    public static final int RED = 0xFFE0576B;

    private AClientStyle() {
    }

    public static void rounded(DrawContext context, int x, int y, int w, int h, int radius, int colour) {
        context.fill(x + radius, y, x + w - radius, y + h, colour);
        context.fill(x, y + radius, x + radius, y + h - radius, colour);
        context.fill(x + w - radius, y + radius, x + w, y + h - radius, colour);
        for (int i = 0; i < radius; i++) {
            int inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - i) * (radius - i)));
            context.fill(x + inset, y + i, x + radius, y + i + 1, colour);
            context.fill(x + w - radius, y + i, x + w - inset, y + i + 1, colour);
            context.fill(x + inset, y + h - i - 1, x + radius, y + h - i, colour);
            context.fill(x + w - radius, y + h - i - 1, x + w - inset, y + h - i, colour);
        }
    }

    public static void border(DrawContext context, int x, int y, int w, int h, int radius, int colour) {
        context.fill(x + radius, y, x + w - radius, y + 1, colour);
        context.fill(x + radius, y + h - 1, x + w - radius, y + h, colour);
        context.fill(x, y + radius, x + 1, y + h - radius, colour);
        context.fill(x + w - 1, y + radius, x + w, y + h - radius, colour);
    }

    /** The panel edge his mockup has: cyan down the left, violet down the right. */
    public static void edge(DrawContext context, int x, int y, int w, int h, int radius) {
        context.fill(x + radius, y, x + w - radius, y + 1, blend(CYAN, PURPLE, 0.5f));
        context.fill(x + radius, y + h - 1, x + w - radius, y + h, blend(CYAN, PURPLE, 0.5f));
        context.fill(x, y + radius, x + 1, y + h - radius, CYAN);
        context.fill(x + w - 1, y + radius, x + w, y + h - radius, PURPLE);
    }

    public static void gradientBar(DrawContext context, int x, int y, int w, int h, int radius, int from, int to) {
        for (int i = 0; i < w; i++) {
            int inset = 0;
            if (i < radius) {
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - i) * (radius - i)));
            } else if (i > w - radius - 1) {
                int d = i - (w - radius - 1);
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - d) * (radius - d)));
            }
            context.fill(x + i, y + inset, x + i + 1, y + h - inset, blend(from, to, (float) i / Math.max(1, w - 1)));
        }
    }

    public static int blend(int a, int b, float t) {
        int aa = (a >>> 24) & 0xFF, ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
        int ba = (b >>> 24) & 0xFF, br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
        int ra = Math.round(aa + (ba - aa) * t);
        int rr = Math.round(ar + (br - ar) * t);
        int rg = Math.round(ag + (bg - ag) * t);
        int rb = Math.round(ab + (bb - ab) * t);
        return (ra << 24) | (rr << 16) | (rg << 8) | rb;
    }

    /** The AClient mark: a hexagon with the cube's faces drawn inside it. */
    public static void mark(DrawContext context, int x, int y, int size) {
        int half = size / 2;
        for (int row = 0; row < size; row++) {
            double t = (double) row / Math.max(1, size - 1);
            int span = (int) Math.round(half * (1 - Math.abs(0.5 - t) * 0.85));
            context.fill(x + half - span, y + row, x + half + span, y + row + 1, blend(CYAN, PURPLE, (float) t));
        }
        context.fill(x + half - 1, y + 2, x + half + 1, y + size - 2, CARD);
        context.fill(x + 2, y + half - 1, x + size - 2, y + half + 1, CARD);
    }

    public static void gear(DrawContext context, int x, int y, int colour) {
        context.fill(x + 3, y, x + 9, y + 12, colour);
        context.fill(x, y + 3, x + 12, y + 9, colour);
        context.fill(x + 4, y + 4, x + 8, y + 8, CARD);
    }

    public static void bolt(DrawContext context, int x, int y, int colour) {
        context.fill(x + 6, y, x + 10, y + 5, colour);
        context.fill(x + 2, y + 4, x + 10, y + 8, colour);
        context.fill(x, y + 7, x + 6, y + 12, colour);
    }

    public static void play(DrawContext context, int x, int y, int colour) {
        for (int row = 0; row < 10; row++) {
            int half = Math.abs(5 - row);
            context.fill(x + (5 - half), y + row, x + 6 + (5 - half), y + row + 1, colour);
        }
    }

    public static void centred(DrawContext context, TextRenderer renderer, String text, int x, int w, int y, int colour) {
        context.drawText(renderer, text, x + (w - renderer.getWidth(text)) / 2, y, colour, false);
    }
}
