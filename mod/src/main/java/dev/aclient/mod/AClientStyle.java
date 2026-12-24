package dev.aclient.mod;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.MutableText;
import net.minecraft.text.Style;
import net.minecraft.text.StyleSpriteSource;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

/**
 * The shapes AClient's panels are drawn from: rounded cards, thin borders, gradients
 * and the small marks. Kept in one place so every panel looks like the same product.
 */
public final class AClientStyle {
    // The launcher's own tokens, copied from src/design/tokens.css: the in-game panels
    // are the same product, so they are drawn from the same numbers.
    public static final int TEXT = 0xFFE8EEF6;
    public static final int MUTED = 0xFF7D8B9C;
    public static final int SOFT = 0xFF9FB0C4;
    /** The dim rows of his cards: readable against the glass, still below the live rows. */
    public static final int TILE_TEXT = 0xFFC4D3E3;
    public static final int GLASS = 0xD20F141C;
    public static final int CARD_SOLID = 0xFF151E29;
    public static final int ACCENT = 0xFF29C9DF;
    public static final int ACCENT_BRIGHT = 0xFF57F7F9;
    public static final int VIOLET = 0xFF8341DC;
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

    /**
     * A one pixel outline that follows the corner arcs, so a rounded row reads as one
     * shape. The straight-edge version left the four corners open, which is what made a
     * row look like a rectangle drawn inside its own fill.
     */
    public static void roundedBorder(DrawContext context, int x, int y, int w, int h, int radius, int colour) {
        for (int i = 0; i < w; i++) {
            int inset = 0;
            if (i < radius) {
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - i) * (radius - i)));
            } else if (i > w - radius - 1) {
                int d = w - 1 - i;
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - d) * (radius - d)));
            }
            context.fill(x + i, y + inset, x + i + 1, y + inset + 1, colour);
            context.fill(x + i, y + h - inset - 1, x + i + 1, y + h - inset, colour);
        }
        for (int j = 0; j < h; j++) {
            int inset = 0;
            if (j < radius) {
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - j) * (radius - j)));
            } else if (j > h - radius - 1) {
                int d = h - 1 - j;
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - d) * (radius - d)));
            }
            context.fill(x + inset, y + j, x + inset + 1, y + j + 1, colour);
            context.fill(x + w - inset - 1, y + j, x + w - inset, y + j + 1, colour);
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
                // The right cap is the left cap mirrored. The old form measured the
                // distance from the wrong end and left the last column at full height,
                // which is the notch his bar does not have.
                int d = w - 1 - i;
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
    /**
     * His mark: the isometric cube the launcher's own rail draws, filled with the accent
     * gradient and edged so the three faces read. Not a new mark and not a blob.
     */
    public static void mark(DrawContext context, int x, int y, int size) {
        int cx = x + size / 2;
        int halfW = size / 2;
        int quarter = Math.max(1, size / 4);
        for (int row = 0; row < size; row++) {
            double halfSpan;
            if (row < quarter) {
                halfSpan = halfW * ((double) row / quarter);
            } else if (row > size - quarter - 1) {
                halfSpan = halfW * ((double) (size - 1 - row) / quarter);
            } else {
                halfSpan = halfW;
            }
            int left = cx - (int) Math.round(halfSpan);
            int right = cx + (int) Math.round(halfSpan);
            float t = (float) row / Math.max(1, size - 1);
            context.fill(left, y + row, right, y + row + 1, blend(CYAN, PURPLE, t));
        }
        // The three edges that make it a cube: up to the top vertex, and out to the two
        // side vertices at the shoulders.
        int shoulder = y + quarter;
        int mid = y + size / 2;
        for (int i = 0; i < size / 2; i++) {
            int px = cx + (i * halfW) / Math.max(1, size / 2);
            context.fill(px, mid - (i * quarter) / Math.max(1, size / 2), px + 1, mid - (i * quarter) / Math.max(1, size / 2) + 1, 0x66FFFFFF);
            context.fill(cx - (i * halfW) / Math.max(1, size / 2), mid - (i * quarter) / Math.max(1, size / 2),
                    cx - (i * halfW) / Math.max(1, size / 2) + 1, mid - (i * quarter) / Math.max(1, size / 2) + 1, 0x66FFFFFF);
        }
        for (int row = shoulder; row < size; row++) {
            context.fill(cx, y + row, cx + 1, y + row + 1, 0x55FFFFFF);
        }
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

    /** AClient's own typeface: the sans the launcher draws with, not the game's pixel font. */
    public static final Identifier UI_FONT = Identifier.of("aclient", "ui");


    /** The wordmark's size of the same typeface, so it is drawn without a matrix scale. */
    public static final Identifier UI_BIG_FONT = Identifier.of("aclient", "ui_big");

    public static MutableText uiBig(String text) {
        return Text.literal(text).setStyle(Style.EMPTY.withFont(new StyleSpriteSource.Font(UI_BIG_FONT)));
    }

    public static int uiBigWidth(TextRenderer renderer, String text) {
        return renderer.getWidth(uiBig(text));
    }

    /**
     * The wordmark: his gradient running through the letters, drawn one character at a
     * time at whole positions. A fractional matrix scale is what made every letter show
     * a second, offset copy.
     */
    public static void gradientTextCrisp(DrawContext context, TextRenderer renderer, String text,
                                         int x, int y, int from, int to) {
        int cursor = x;
        for (int i = 0; i < text.length(); i++) {
            String ch = String.valueOf(text.charAt(i));
            float t = text.length() <= 1 ? 0f : (float) i / (text.length() - 1);
            context.drawText(renderer, uiBig(ch), cursor, y, blend(from, to, t), false);
            cursor += uiBigWidth(renderer, ch);
        }
    }

    /** The wordmark's size, for the one number on a card that has to shout. */
    public static void uiBigText(DrawContext context, TextRenderer renderer, String text,
                                 int x, int y, int colour) {
        context.drawText(renderer, uiBig(text), x, y, colour, false);
    }

    /** A gauge: an arc filled to `share`, drawn in the accent gradient. */
    public static void gauge(DrawContext context, int x, int y, int size, float share) {
        int cx = x + size / 2;
        int cy = y + size / 2;
        int radius = size / 2;
        for (int degrees = -90; degrees <= 90; degrees++) {
            double radians = Math.toRadians(degrees);
            int px = cx + (int) Math.round(radius * Math.sin(radians));
            int py = cy - (int) Math.round(radius * Math.cos(radians));
            boolean filled = (degrees + 90) / 180f <= share;
            context.fill(px, py, px + 1, py + 1, filled ? ACCENT_BRIGHT : 0x33FFFFFF);
            int inner = radius - 3;
            int ix = cx + (int) Math.round(inner * Math.sin(radians));
            int iy = cy - (int) Math.round(inner * Math.cos(radians));
            context.fill(ix, iy, ix + 1, iy + 1, filled ? ACCENT : 0x22FFFFFF);
        }
    }

    public static MutableText ui(String text) {
        return Text.literal(text).setStyle(Style.EMPTY.withFont(new StyleSpriteSource.Font(UI_FONT)));
    }

    public static int uiWidth(TextRenderer renderer, String text) {
        return renderer.getWidth(ui(text));
    }

    public static void uiText(DrawContext context, TextRenderer renderer, String text, int x, int y, int colour) {
        context.drawText(renderer, ui(text), x, y, colour, false);
    }

    /** The type with a pixel of extra space between letters, the way his subtitle sets. */
    public static void uiTracked(DrawContext context, TextRenderer renderer, String text,
                                 int x, int y, int tracking, int colour) {
        int cursor = x;
        for (int i = 0; i < text.length(); i++) {
            String ch = String.valueOf(text.charAt(i));
            context.drawText(renderer, ui(ch), cursor, y, colour, false);
            cursor += uiWidth(renderer, ch) + tracking;
        }
    }

    public static void uiCentred(DrawContext context, TextRenderer renderer, String text,
                                 int x, int w, int y, int colour) {
        context.drawText(renderer, ui(text), x + (w - uiWidth(renderer, text)) / 2, y, colour, false);
    }

    /** The scale that fits `text` into `maxWidth`, never larger than `cap`. */
    public static float fit(TextRenderer renderer, String text, int maxWidth, float cap) {
        int width = uiWidth(renderer, text);
        if (width <= 0 || maxWidth <= 0) {
            return cap;
        }
        return Math.min(cap, (float) maxWidth / width);
    }

    /** The same type at a smaller scale, for a label that has to fit a narrow box. */
    public static void uiTextScaled(DrawContext context, TextRenderer renderer, String text,
                                    int x, int y, float scale, int colour) {
        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.scale(scale, scale);
        context.drawText(renderer, ui(text), Math.round(x / scale), Math.round(y / scale), colour, false);
        matrices.popMatrix();
    }

    public static void uiCentredScaled(DrawContext context, TextRenderer renderer, String text,
                                       int x, int w, int y, float scale, int colour) {
        int width = Math.round(uiWidth(renderer, text) * scale);
        uiTextScaled(context, renderer, text, x + (w - width) / 2, y, scale, colour);
    }

    /** Text drawn with the accent running through it, the way his wordmark is. */
    public static void gradientText(DrawContext context, TextRenderer renderer, String text,
                                    int x, int y, int from, int to, float scale) {
        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.scale(scale, scale);
        int cursor = x;
        for (int i = 0; i < text.length(); i++) {
            String ch = String.valueOf(text.charAt(i));
            float t = text.length() <= 1 ? 0f : (float) i / (text.length() - 1);
            context.drawText(renderer, ui(ch), Math.round(cursor / scale), Math.round(y / scale),
                    blend(from, to, t), false);
            // The advance is the typeface's own, not the pixel font's: measuring the
            // plain character is what made the wordmark's letters sit on top of each other.
            cursor += uiWidth(renderer, ch);
        }
        matrices.popMatrix();
    }

    public static void centred(DrawContext context, TextRenderer renderer, String text, int x, int w, int y, int colour) {
        context.drawText(renderer, text, x + (w - renderer.getWidth(text)) / 2, y, colour, false);
    }

    /** A one-pixel border that runs from the accent to the violet, like the launcher's. */
    public static void gradientBorder(DrawContext context, int x, int y, int w, int h, int radius) {
        // The hairline runs all the way round: along the top and bottom it follows the
        // corner arcs instead of stopping at them, so the card reads rounded rather than
        // square, and it fades along the edge the way his does.
        for (int i = 0; i < w; i++) {
            int colour = blend(0x8829C9DF, 0x888341DC, (float) i / Math.max(1, w - 1));
            int inset = 0;
            if (i < radius) {
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - i) * (radius - i)));
            } else if (i > w - radius - 1) {
                int d = w - 1 - i;
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - d) * (radius - d)));
            }
            context.fill(x + i, y + inset, x + i + 1, y + inset + 1, colour);
            context.fill(x + i, y + h - inset - 1, x + i + 1, y + h - inset, colour);
        }
        for (int j = 0; j < h; j++) {
            int inset = 0;
            if (j < radius) {
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - j) * (radius - j)));
            } else if (j > h - radius - 1) {
                int d = h - 1 - j;
                inset = radius - (int) Math.round(Math.sqrt(radius * radius - (radius - d) * (radius - d)));
            }
            context.fill(x + inset, y + j, x + inset + 1, y + j + 1,
                    blend(0x8829C9DF, 0x888341DC, (float) inset / Math.max(1, w - 1)));
            context.fill(x + w - inset - 1, y + j, x + w - inset, y + j + 1,
                    blend(0x8829C9DF, 0x888341DC, (float) (w - inset - 1) / Math.max(1, w - 1)));
        }
    }

    /** A switch: the track and the knob, at the state it is really in. */
    public static void toggleSwitch(DrawContext context, int x, int y, boolean on) {
        int w = 22;
        int h = 12;
        rounded(context, x, y, w, h, 6, on ? 0xFF1B5C46 : 0xFF202B38);
        border(context, x, y, w, h, 6, on ? ACCENT : 0xFF2C3947);
        int knob = on ? x + w - 11 : x + 2;
        rounded(context, knob, y + 2, 8, 8, 4, on ? ACCENT_BRIGHT : 0xFF6C7A8A);
    }

    /** The row icons, drawn small and flat: they sit on one axis in every panel. */
    public static void icon(DrawContext context, int kind, int x, int y, int colour) {
        switch (kind) {
            case ICON_PLAY -> {
                for (int row = 0; row < 8; row++) {
                    int half = Math.abs(4 - row);
                    context.fill(x + 2 + (4 - half), y + row, x + 4 + (4 - half), y + row + 1, colour);
                }
            }
            case ICON_GEAR -> {
                context.fill(x + 2, y, x + 8, y + 10, colour);
                context.fill(x, y + 2, x + 10, y + 8, colour);
                context.fill(x + 3, y + 3, x + 7, y + 7, CARD_SOLID);
            }
            case ICON_BOLT -> {
                context.fill(x + 5, y, x + 8, y + 4, colour);
                context.fill(x + 2, y + 3, x + 8, y + 6, colour);
                context.fill(x, y + 5, x + 5, y + 10, colour);
            }
            case ICON_SLIDERS -> {
                for (int i = 0; i < 3; i++) {
                    int row = y + 1 + i * 4;
                    context.fill(x, row, x + 10, row + 1, colour);
                    context.fill(x + (i == 1 ? 6 : 2), row - 1, x + (i == 1 ? 8 : 4), row + 2, colour);
                }
            }
            case ICON_MODS -> {
                context.fill(x, y, x + 6, y + 6, colour);
                context.fill(x + 4, y + 4, x + 10, y + 10, colour);
                context.fill(x + 1, y + 1, x + 5, y + 5, CARD_SOLID);
            }
            case ICON_GLOBE -> {
                context.fill(x + 1, y, x + 9, y + 1, colour);
                context.fill(x + 1, y + 9, x + 9, y + 10, colour);
                context.fill(x, y + 1, x + 1, y + 9, colour);
                context.fill(x + 9, y + 1, x + 10, y + 9, colour);
                context.fill(x + 1, y + 4, x + 9, y + 5, colour);
                context.fill(x + 4, y + 1, x + 5, y + 9, colour);
            }
            case ICON_TROPHY -> {
                context.fill(x + 2, y, x + 8, y + 5, colour);
                context.fill(x + 4, y + 5, x + 6, y + 8, colour);
                context.fill(x + 2, y + 8, x + 8, y + 10, colour);
                context.fill(x, y + 1, x + 2, y + 3, colour);
                context.fill(x + 8, y + 1, x + 10, y + 3, colour);
            }
            case ICON_POWER -> {
                context.fill(x + 4, y, x + 6, y + 5, colour);
                context.fill(x + 1, y + 2, x + 2, y + 7, colour);
                context.fill(x + 8, y + 2, x + 9, y + 7, colour);
                context.fill(x + 1, y + 7, x + 9, y + 9, colour);
            }
            default -> context.fill(x, y + 4, x + 10, y + 6, colour);
        }
    }

    public static final int ICON_PLAY = 0;
    public static final int ICON_GEAR = 1;
    public static final int ICON_BOLT = 2;
    public static final int ICON_SLIDERS = 3;
    public static final int ICON_MODS = 4;
    public static final int ICON_GLOBE = 5;
    public static final int ICON_TROPHY = 6;
    public static final int ICON_POWER = 7;
}
