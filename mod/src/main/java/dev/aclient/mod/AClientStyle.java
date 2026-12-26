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
     * A switch: the track lit green when it is on and red when it is off, with the knob
     * at the end the state puts it. The same shape the launcher draws, at the size a row
     * in a game card can hold.
     */
    public static void switchControl(DrawContext context, int x, int y, int w, int h, boolean on) {
        int radius = h / 2;
        rounded(context, x, y, w, h, radius, on ? GREEN : RED);
        int knob = h - 4;
        int knobX = on ? x + w - knob - 2 : x + 2;
        rounded(context, knobX, y + 2, knob, knob, knob / 2, 0xFFF4FAFF);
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
    /**
     * His frame-rate gauge: an upper half arc with a needle, the swept part bright and
     * the rest dim. Drawn from the same numbers at any size, so it holds up small.
     */
    public static void speedo(DrawContext context, int x, int y, int size, float share) {
        int cx = x + size / 2;
        // His gauge sits on its base: the arc's ends are below the centre, so the needle
        // sweeps up out of the bottom of the dial rather than out of its middle.
        int cy = y + size / 2 + size / 4;
        int radius = size / 2;
        float clamped = Math.max(0f, Math.min(1f, share));
        for (int degrees = 180; degrees >= 0; degrees--) {
            double radians = Math.toRadians(degrees);
            boolean swept = (180 - degrees) / 180f <= clamped;
            for (int thickness = 0; thickness < 2; thickness++) {
                int r = radius - thickness;
                int px = cx + (int) Math.round(r * Math.cos(radians));
                int py = cy - (int) Math.round(r * Math.sin(radians));
                context.fill(px, py, px + 1, py + 1, swept ? ACCENT_BRIGHT : 0x33FFFFFF);
            }
        }
        double needle = Math.toRadians(180 - 180 * clamped);
        for (int step = 0; step <= radius - 2; step++) {
            int px = cx + (int) Math.round(step * Math.cos(needle));
            int py = cy - (int) Math.round(step * Math.sin(needle));
            context.fill(px, py, px + 1, py + 1, ACCENT);
        }
        context.fill(cx - 1, cy - 1, cx + 1, cy + 1, ACCENT_BRIGHT);
    }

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

    /**
     * The row icons: the seven marks in his drawing, drawn as outlined glyphs rather
     * than blocks. Each one is laid out in a 20x20 design box and scaled to the size the
     * caller asks for, so the same glyph serves a 14 unit row and a larger tile. The
     * shapes follow his reference: a cog for Settings, a bolt for the optimizer, sliders
     * for Options, a puzzle with a small cog for Mods, a globe with a server rack for
     * Servers, a cup for Advancements, and a door with an arrow for Disconnect.
     */
    public static void icon(DrawContext context, int kind, int x, int y, int size) {
        icon(context, kind, x, y, size, 0);
    }

    /** The same glyphs in one colour, for the rows whose state recolours them. */
    public static void icon(DrawContext context, int kind, int x, int y, int size, int colour) {
        Pen pen = new Pen(context, x, y, size / 20f, colour);
        switch (kind) {
            case ICON_PLAY -> play(pen);
            case ICON_GEAR -> gear(pen, 10, 10, 9.2f, 7f, 8, 2.9f, 1.7f, pen.ink(0xFF35C6F4));
            case ICON_BOLT -> bolt(pen, pen.ink(0xFF3CE58B));
            case ICON_SLIDERS -> sliders(pen, pen.ink(0xFF9A8BF8), pen.ink(0xFF6FA8FF));
            case ICON_MODS -> {
                puzzle(pen, pen.ink(0xFF6C9BF8));
                // His two shapes never share an edge: the gear carries a ring of the card's
                // own colour around it, so the blue and the violet always have a gap.
                pen.maskCentred(16.2f, 14.2f, MODS_GEAR, pen.ink(0xFF9A6BF0), 1);
            }
            case ICON_GLOBE -> {
                globe(pen, pen.ink(0xFF3FD2F0), pen.ink(0xFF8B6BF5));
            }
            case ICON_TROPHY -> trophy(pen, pen.ink(0xFF9A6BF0), pen.ink(0xFF6F8BFA));
            case ICON_POWER -> logout(pen, pen.ink(0xFFE0576B));
            case ICON_STACK -> stack(pen);
            default -> pen.line(2f, 10f, 18f, 10f, 1.4f, pen.ink(0xFF7D8B9C));
        }
    }

    /** A filled triangle, for the resume bar. */
    /** The launcher's Versions mark: a plate over two chevrons. */
    private static void stack(Pen pen) {
        pen.fill(new float[]{10f, 2.6f, 18f, 7.2f, 10f, 11.8f, 2f, 7.2f});
        pen.fill(new float[]{2.6f, 10.8f, 4.6f, 9.7f, 10f, 12.9f, 15.4f, 9.7f, 17.4f, 10.8f, 10f, 15.2f});
        pen.fill(new float[]{2.6f, 15.2f, 4.6f, 14.1f, 10f, 17.3f, 15.4f, 14.1f, 17.4f, 15.2f, 10f, 19.6f});
    }

    private static void play(Pen pen) {
        pen.fill(new float[]{5f, 2f, 17f, 10f, 5f, 18f});
    }

    /**
     * A cog drawn as one toothed silhouette rather than a ring with spokes: the spokes of
     * a ring close up into a block at this size, and a silhouette still reads as a cog.
     */
    private static void gear(Pen pen, float cx, float cy, float outer, float inner, int teeth, float hole, float width, int colour) {
        int steps = teeth * 4;
        float[] points = new float[steps * 2];
        for (int i = 0; i < steps; i++) {
            double angle = Math.PI * 2 * i / steps;
            float radius = (i % 4) < 2 ? outer : inner;
            points[i * 2] = cx + (float) Math.cos(angle) * radius;
            points[i * 2 + 1] = cy + (float) Math.sin(angle) * radius;
        }
        pen.polygon(width, colour, points);
        pen.circle(cx, cy, hole, width, colour);
    }

    /**
     * His gear at the eleven pixels it is actually drawn across: a rim with three notches
     * cut into it and a hole in the middle, laid out one pixel per character so the shape
     * keeps its own grid at any GUI scale. Four notches at this size closed the rim into
     * scattered specks; three leave each tooth a whole pixel to stand on.
     */
    private static final String[] MODS_GEAR = {
            "....#.#....",
            "..#######..",
            ".#########.",
            ".###...###.",
            "###.....###",
            "###..#..###",
            "###.....###",
            ".###...###.",
            "..#######..",
            "..#######..",
            "....###....",
    };

    /** The optimizer's bolt, drawn as his outline. */
    private static void bolt(Pen pen, int colour) {
        pen.polygon(1.6f, colour, 12.5f, 1.5f, 4.5f, 12f, 9.6f, 12f, 8.3f, 18.5f, 16.5f, 8.2f, 11.3f, 8.2f);
    }

    /** Three sliders with their knobs, the top and bottom knobs right, the middle left. */
    private static void sliders(Pen pen, int colA, int colB) {
        for (int i = 0; i < 3; i++) {
            float y = 4f + i * 6f;
            pen.line(1f, y, 19f, y, 1.5f, i == 1 ? colB : colA);
            float knobX = i == 1 ? 6f : (i == 0 ? 14.5f : 13.5f);
            pen.circle(knobX, y, 2.4f, 1.6f, i == 1 ? colB : colA);
        }
    }

    /** A puzzle piece with the knob on its top edge, filling the box as his does. */
    private static void puzzle(Pen pen, int colour) {
        float w = 1.7f;
        pen.line(1.5f, 2f, 1.5f, 18.5f, w, colour);
        pen.line(1.5f, 18.5f, 12.5f, 18.5f, w, colour);
        pen.line(12.5f, 18.5f, 12.5f, 2f, w, colour);
        pen.line(12.5f, 2f, 9.3f, 2f, w, colour);
        pen.arc(7f, 2f, 2.3f, w, 180, 360, colour);
        pen.line(4.7f, 2f, 1.5f, 2f, w, colour);
    }

    /** A globe with a server rack in its lower right corner, his two-tone mark. */
    private static void globe(Pen pen, int colA, int colB) {
        pen.circle(8.6f, 8.6f, 7.6f, 1.5f, colA);
        pen.arc(8.6f, 8.6f, 7.6f, 1.4f, 20, 160, colA);
        pen.arc(8.6f, 8.6f, 7.6f, 1.4f, 200, 340, colA);
        pen.line(1f, 8.6f, 16.2f, 8.6f, 1.4f, colA);
        pen.line(8.6f, 1f, 8.6f, 16.2f, 1.4f, colA);
        pen.rect(13f, 13f, 6.4f, 6.4f, 1.6f, 1.4f, colB);
        pen.line(14.6f, 15.4f, 18f, 15.4f, 1.2f, colB);
        pen.line(14.6f, 17.4f, 18f, 17.4f, 1.2f, colB);
    }

    /** The cup, its two handles, the stem and the base. */
    private static void trophy(Pen pen, int colA, int colB) {
        pen.line(4.6f, 3.4f, 15.4f, 3.4f, 1.5f, colA);
        pen.arc(10f, 3.4f, 5.4f, 1.6f, 0, 180, colA);
        pen.line(4.6f, 3.4f, 4.6f, 5.4f, 1.5f, colA);
        pen.line(15.4f, 3.4f, 15.4f, 5.4f, 1.5f, colA);
        pen.arc(10f, 5.4f, 5.4f, 1.6f, 20, 160, colA);
        pen.line(10f, 10.8f, 10f, 15.4f, 1.6f, colB);
        pen.line(6.4f, 17.6f, 13.6f, 17.6f, 1.7f, colB);
        pen.line(8.2f, 15.4f, 11.8f, 15.4f, 1.4f, colB);
        pen.arc(3.4f, 3.2f, 2.6f, 1.4f, 90, 270, colA);
        pen.arc(16.6f, 3.2f, 2.6f, 1.4f, 270, 450, colA);
    }

    /** The door with the arrow leaving it: Disconnect. */
    private static void logout(Pen pen, int colour) {
        pen.line(8.4f, 1.6f, 3.4f, 1.6f, 1.7f, colour);
        pen.line(3.4f, 1.6f, 3.4f, 18.4f, 1.7f, colour);
        pen.line(3.4f, 18.4f, 8.4f, 18.4f, 1.7f, colour);
        pen.line(9.6f, 10f, 18.4f, 10f, 1.7f, colour);
        pen.line(14.4f, 6f, 18.4f, 10f, 1.7f, colour);
        pen.line(18.4f, 10f, 14.4f, 14f, 1.7f, colour);
    }

    /** Draws in a 20x20 design box: every glyph above is written in those units. */
    private static final class Pen {
        private final DrawContext context;
        private final float originX;
        private final float originY;
        private final float scale;
        private final int mono;

        Pen(DrawContext context, float originX, float originY, float scale, int mono) {
            this.context = context;
            this.originX = originX;
            this.originY = originY;
            this.scale = scale;
            this.mono = mono;
        }

        /** The colour a glyph asks for, unless the caller has recoloured the whole mark. */
        int ink(int colour) {
            return mono == 0 ? colour : mono;
        }



        private void dot(float x, float y, float radius, int colour) {
            float cx = originX + x * scale;
            float cy = originY + y * scale;
            float r = Math.max(0.7f, radius * scale);
            int x0 = (int) Math.floor(cx - r);
            int x1 = (int) Math.ceil(cx + r);
            int y0 = (int) Math.floor(cy - r);
            int y1 = (int) Math.ceil(cy + r);
            for (int py = y0; py < y1; py++) {
                for (int px = x0; px < x1; px++) {
                    float dx = px + 0.5f - cx;
                    float dy = py + 0.5f - cy;
                    if (dx * dx + dy * dy <= r * r) {
                        context.fill(px, py, px + 1, py + 1, colour);
                    }
                }
            }
        }

        void line(float x0, float y0, float x1, float y1, float width, int colour) {
            float len = (float) Math.hypot(x1 - x0, y1 - y0);
            int steps = Math.max(1, (int) (len * 2 * Math.max(1f, scale)));
            for (int i = 0; i <= steps; i++) {
                float t = i / (float) steps;
                dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2f, colour);
            }
        }

        void circle(float cx, float cy, float radius, float width, int colour) {
            arc(cx, cy, radius, width, 0, 360, colour);
        }

        void arc(float cx, float cy, float radius, float width, float from, float to, int colour) {
            int steps = Math.max(8, (int) (radius * 6));
            for (int i = 0; i <= steps; i++) {
                double a = Math.toRadians(from + (to - from) * i / (float) steps);
                dot(cx + (float) Math.cos(a) * radius, cy + (float) Math.sin(a) * radius, width / 2f, colour);
            }
        }

        void rect(float x, float y, float w, float h, float radius, float width, int colour) {
            line(x + radius, y, x + w - radius, y, width, colour);
            line(x + radius, y + h, x + w - radius, y + h, width, colour);
            line(x, y + radius, x, y + h - radius, width, colour);
            line(x + w, y + radius, x + w, y + h - radius, width, colour);
            arc(x + radius, y + radius, radius, width, 180, 270, colour);
            arc(x + w - radius, y + radius, radius, width, 270, 360, colour);
            arc(x + w - radius, y + h - radius, radius, width, 0, 90, colour);
            arc(x + radius, y + h - radius, radius, width, 90, 180, colour);
        }

        /**
         * A mask drawn one pixel per character, stepped by whole pixels so the shape keeps
         * its own pixel grid at any GUI scale instead of being smeared across a fraction.
         */
        void mask(float x, float y, String[] rows, int colour) {
            maskInto(x, y, rows, colour, 0);
        }

        /**
         * The mask centred on a point of the design grid, so a shape laid out in its own
         * pixels still lands on the same centre at every size the caller asks for.
         */
        void maskCentred(float cx, float cy, String[] rows, int colour, int gap) {
            int step = Math.max(1, Math.round(scale));
            int cols = rows[0].length();
            float x = cx - (cols * step) / (2f * scale);
            float y = cy - (rows.length * step) / (2f * scale);
            maskWithGap(x, y, rows, colour, gap);
        }

        /** The same mask with a pixel of `gap` all round it, so two marks never touch. */
        void maskWithGap(float x, float y, String[] rows, int colour, int gap) {
            maskInto(x, y, rows, gap, 1);
            maskInto(x, y, rows, colour, 0);
        }

        private void maskInto(float x, float y, String[] rows, int colour, int grow) {
            int step = Math.max(1, Math.round(scale));
            int ox = Math.round(originX + x * scale);
            int oy = Math.round(originY + y * scale);
            for (int row = 0; row < rows.length; row++) {
                String line = rows[row];
                for (int col = 0; col < line.length(); col++) {
                    if (line.charAt(col) == '#') {
                        int px = ox + col * step;
                        int py = oy + row * step;
                        context.fill(px - grow * step, py - grow * step,
                                px + (1 + grow) * step, py + (1 + grow) * step, colour);
                    }
                }
            }
        }

        /** A filled disc, on the design grid. */
        void disc(float cx, float cy, float radius, int colour) {
            int x0 = (int) Math.floor(originX + (cx - radius) * scale);
            int x1 = (int) Math.ceil(originX + (cx + radius) * scale);
            int y0 = (int) Math.floor(originY + (cy - radius) * scale);
            int y1 = (int) Math.ceil(originY + (cy + radius) * scale);
            for (int py = y0; py < y1; py++) {
                for (int px = x0; px < x1; px++) {
                    float dx = (px + 0.5f - originX) / scale - cx;
                    float dy = (py + 0.5f - originY) / scale - cy;
                    if (dx * dx + dy * dy <= radius * radius) {
                        context.fill(px, py, px + 1, py + 1, colour);
                    }
                }
            }
        }

        /** A closed outline through the points, given x,y pairs. */
        void polygon(float width, int colour, float... points) {
            for (int i = 0; i < points.length; i += 2) {
                int j = (i + 2) % points.length;
                line(points[i], points[i + 1], points[j], points[j + 1], width, colour);
            }
        }

        /** A filled shape through the points, given x,y pairs, on the design grid. */
        void fill(float... points) {
            float minY = Float.MAX_VALUE;
            float maxY = -Float.MAX_VALUE;
            for (int i = 1; i < points.length; i += 2) {
                minY = Math.min(minY, points[i]);
                maxY = Math.max(maxY, points[i]);
            }
            int y0 = (int) Math.floor(originY + minY * scale);
            int y1 = (int) Math.ceil(originY + maxY * scale);
            for (int py = y0; py < y1; py++) {
                float local = (py + 0.5f - originY) / scale;
                float left = Float.MAX_VALUE;
                float right = -Float.MAX_VALUE;
                for (int i = 0; i < points.length; i += 2) {
                    int j = (i + 2) % points.length;
                    float ax = points[i];
                    float ay = points[i + 1];
                    float bx = points[j];
                    float by = points[j + 1];
                    if ((local >= Math.min(ay, by)) && (local <= Math.max(ay, by)) && ay != by) {
                        float t = (local - ay) / (by - ay);
                        float x = ax + (bx - ax) * t;
                        left = Math.min(left, x);
                        right = Math.max(right, x);
                    }
                }
                if (left <= right) {
                    int px0 = (int) Math.floor(originX + left * scale);
                    int px1 = (int) Math.ceil(originX + right * scale);
                    for (int px = px0; px < px1; px++) {
                        context.fill(px, py, px + 1, py + 1, mono == 0 ? 0xFFFFFFFF : mono);
                    }
                }
            }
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
    /** Three plates, the launcher's own Versions mark. */
    public static final int ICON_STACK = 8;
}
