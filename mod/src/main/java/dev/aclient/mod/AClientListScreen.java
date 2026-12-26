package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * AClient's in-game card, in the launcher's own settings language: the mark and the
 * screen's name at the top, uppercase section labels over groups of rows, one row per
 * thing with an icon on the left, its name, and its state on the right, a foot line, and
 * a scrollbar when the list is taller than the card.
 *
 * It is sized to be read: the card is nearly as wide as the game window allows and the
 * type is drawn above the pixel font's own size, so a row can be read at a glance rather
 * than squinted at.
 *
 * The keys are the title screen's, so anything that can drive that screen can drive
 * these: Tab and Shift+Tab move, Enter or Space acts, Escape goes back. The wheel
 * scrolls, and the selection always stays inside the part of the list that is showing.
 */
public abstract class AClientListScreen extends Screen {
    protected static final int PANEL_W = 296;
    protected static final int PAD = 15;
    protected static final int HEADER = 58;
    protected static final int ROW_H = 30;
    protected static final int GAP = 5;
    protected static final int SECTION_H = 20;
    protected static final int FOOT = 30;
    private static final int BAR_W = 3;
    /** The switch at the right end of a row: the size of the thing a finger presses. */
    static final int SWITCH_W = 30;
    static final int SWITCH_H = 14;

    private static final float LABEL_SCALE = 1.3f;
    private static final float NOTE_SCALE = 1.1f;
    private static final float TITLE_SCALE = 1.45f;

    /** One row: what it says, what its state says, and what it does. */
    protected static final class Row {
        final String section;
        final String label;
        final String note;
        final int icon;
        final int noteColour;
        final Runnable action;
        /** Null for a row with a word on its right; true or false for one with a switch. */
        final Boolean toggle;

        protected Row(String section, String label, String note, int icon, int noteColour, Runnable action) {
            this(section, label, note, icon, noteColour, null, action);
        }

        protected Row(String section, String label, String note, int icon, int noteColour, Boolean toggle,
                      Runnable action) {
            this.section = section;
            this.label = label;
            this.note = note;
            this.icon = icon;
            this.noteColour = noteColour;
            this.toggle = toggle;
            this.action = action;
        }

        protected Row(String label, String note, int icon, int noteColour, Runnable action) {
            this("", label, note, icon, noteColour, action);
        }
    }

    protected final Screen parent;
    protected final List<Row> rows = new ArrayList<>();
    protected String note = "";
    protected int selected;
    protected int scroll;
    protected int hovered = -1;

    protected int originX;
    protected int originY;
    protected int panelH;
    protected float uiScale = 1f;

    private int[] tops = new int[0];
    private boolean[] headed = new boolean[0];

    protected AClientListScreen(Screen parent, String title) {
        super(Text.literal(title));
        this.parent = parent;
    }

    protected abstract String title();

    protected abstract String subtitle();

    /** The rows as they are right now: called whenever the list changes. */
    protected abstract void refresh();

    /** The line under the list: what the keys do, or what just happened. */
    protected abstract String footer();

    /** Where the card sits: centred, or along the bottom so the world above it is free. */
    protected boolean cardAtBottom() {
        return false;
    }

    protected int listTop() {
        return HEADER + 4;
    }

    /**
     * Lays the rows out from the header down, putting a section label above the first row
     * of each group. The card's height follows from this, so a longer list makes a taller
     * card rather than a squeezed one.
     */
    protected void layout() {
        tops = new int[rows.size()];
        headed = new boolean[rows.size()];
        int y = listTop();
        String last = null;
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            if (row.section != null && !row.section.isEmpty() && !row.section.equals(last)) {
                headed[i] = true;
                y += SECTION_H;
                last = row.section;
            }
            tops[i] = y;
            y += ROW_H + GAP;
        }
    }

    private int contentBottom() {
        if (tops.length == 0) {
            return listTop() + ROW_H;
        }
        return tops[tops.length - 1] + ROW_H;
    }

    /** How many rows fit between the header and the foot from the current scroll. */
    protected int visibleRows() {
        if (tops.length == 0) {
            return 0;
        }
        int limit = panelH - FOOT;
        int count = 0;
        for (int i = scroll; i < tops.length; i++) {
            int y = tops[i] - tops[scroll] + listTop();
            if (y + ROW_H > limit) {
                break;
            }
            count++;
        }
        return Math.max(1, count);
    }

    @Override
    protected void init() {
        refresh();
        layout();
        // A fresh screen starts at the top with the first row chosen: neither the
        // selection nor the scroll is carried in from whatever opened it.
        selected = 0;
        scroll = 0;
        layoutCard();
        clampScroll();
        AClientHud.log(title() + " opened with " + rows.size() + " rows, "
                + visibleRows() + " visible, card " + PANEL_W + "x" + panelH
                + " at " + originX + "," + originY + " scale " + uiScale);
    }

    /**
     * The card's size and place, computed from the canvas as it is right now. A window
     * that changes size after the screen opens would otherwise leave the card laid out
     * for the old one - which is what pushed it off the left of the screen.
     */
    protected void layoutCard() {
        int natural = contentBottom() + FOOT;
        int tallest = Math.max(listTop() + ROW_H + FOOT, Math.round(this.height * 0.88f));
        panelH = Math.min(natural, tallest);
        uiScale = Math.min(1f, Math.min((this.height * 0.88f) / panelH, (this.width * 0.86f) / PANEL_W));
        originX = Math.round((this.width - PANEL_W * uiScale) / 2f);
        originY = cardAtBottom()
                ? Math.round(this.height - panelH * uiScale - 8)
                : Math.round((this.height - panelH * uiScale) / 2f);
    }

    private void clampScroll() {
        int visible = visibleRows();
        if (selected < scroll) {
            scroll = selected;
        }
        if (selected >= scroll + visible) {
            scroll = selected - visible + 1;
        }
        int most = Math.max(0, rows.size() - visible);
        scroll = Math.max(0, Math.min(scroll, most));
    }

    /** A row's top edge in card units at the current scroll. */
    private int rowY(int index) {
        if (tops.length == 0) {
            return listTop();
        }
        return tops[index] - tops[scroll] + listTop();
    }

    private boolean inList(int index) {
        return index >= scroll && rowY(index) + ROW_H <= panelH - FOOT + 1;
    }

    private void click() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 1.0F));
    }

    private void hover() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 0.3F));
    }

    @Override
    public void close() {
        MinecraftClient.getInstance().setScreen(this.parent);
    }

    @Override
    public boolean shouldPause() {
        return true;
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        // The game's own background pass blurs the world once per frame; doing it here
        // as well throws "Can only blur once per frame".
        super.renderBackground(context, mouseX, mouseY, delta);
        context.fill(0, 0, this.width, this.height, 0x66040A12);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        AClientHud.readout(context, this.textRenderer);
        layoutCard();

        int mx = Math.round((mouseX - originX) / uiScale);
        int my = Math.round((mouseY - originY) / uiScale);

        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.translate(originX, originY);
        matrices.scale(uiScale, uiScale);

        AClientStyle.rounded(context, 0, 0, PANEL_W, panelH, AClientMetrics.RADIUS, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, 0, 0, PANEL_W, panelH, AClientMetrics.RADIUS);

        drawHeader(context);

        int under = -1;
        for (int i = scroll; i < rows.size() && inList(i); i++) {
            Row row = rows.get(i);
            int y = rowY(i);
            if (headed[i]) {
                AClientStyle.uiTracked(context, this.textRenderer, row.section, PAD + 2, y - SECTION_H + 8,
                        1, AClientStyle.MUTED);
            }
            boolean hot = mx >= PAD && mx < PANEL_W - PAD && my >= y && my < y + ROW_H;
            if (hot) {
                under = i;
            }
            drawRow(context, row, y, i == selected, hot);
        }

        if (under >= 0 && under != hovered) {
            hover();
        }
        hovered = under;

        drawBar(context);
        drawFoot(context);

        matrices.popMatrix();
    }

    private void drawHeader(DrawContext context) {
        AClientStyle.mark(context, PAD, PAD - 3, 18);
        AClientStyle.uiTextScaled(context, this.textRenderer, title(), PAD + 26, PAD - 5, TITLE_SCALE, AClientStyle.TEXT);
        String sub = subtitle();
        if (!sub.isEmpty()) {
            AClientStyle.uiTextScaled(context, this.textRenderer, sub, PAD + 26, PAD + 16, 1.05f, AClientStyle.MUTED);
        }
        context.fill(PAD, HEADER - 6, PANEL_W - PAD, HEADER - 5, 0x33FFFFFF);
    }

    private void drawRow(DrawContext context, Row row, int y, boolean focused, boolean hot) {
        int x = PAD;
        int w = PANEL_W - PAD * 2;
        boolean lit = focused || hot;
        AClientStyle.rounded(context, x, y, w, ROW_H, AClientMetrics.ROW_RADIUS,
                lit ? AClientStyle.ROW_HOT : AClientStyle.ROW);
        AClientStyle.roundedBorder(context, x, y, w, ROW_H, AClientMetrics.ROW_RADIUS,
                lit ? AClientStyle.ACCENT : AClientStyle.EDGE);

        AClientStyle.icon(context, row.icon, x + 11, y + (ROW_H - 16) / 2, 16,
                lit ? 0xFFF4FAFF : 0xFF35E3F0);

        int labelX = x + 36;
        int right = x + w - 13;
        if (row.toggle != null) {
            right -= SWITCH_W + 8;
        }
        int noteW = row.note.isEmpty() ? 0 : Math.round(AClientStyle.uiWidth(this.textRenderer, row.note) * NOTE_SCALE);
        int noteX = right - noteW;
        int room = Math.round((noteX - 10 - labelX) / LABEL_SCALE);
        AClientStyle.uiTextScaled(context, this.textRenderer, fit(row.label, room), labelX,
                Math.round(y + (ROW_H - 8 * LABEL_SCALE) / 2f), LABEL_SCALE,
                lit ? AClientStyle.TEXT : 0xFFC9D8EC);
        if (!row.note.isEmpty()) {
            AClientStyle.uiTextScaled(context, this.textRenderer, row.note, noteX,
                    Math.round(y + (ROW_H - 8 * NOTE_SCALE) / 2f), NOTE_SCALE, row.noteColour);
        }
        if (row.toggle != null) {
            AClientStyle.switchControl(context, x + w - 13 - SWITCH_W, y + (ROW_H - SWITCH_H) / 2,
                    SWITCH_W, SWITCH_H, row.toggle);
        }
    }

    /** A label that keeps its whole word: it is cut with a full stop, never mid-letter. */
    private String fit(String text, int room) {
        if (room <= 0 || AClientStyle.uiWidth(this.textRenderer, text) <= room) {
            return text;
        }
        AClientHud.log("footer cut to fit the card: \"" + text + "\" needs "
                + AClientStyle.uiWidth(this.textRenderer, text) + ", the card leaves " + room);
        String cut = text;
        while (cut.length() > 1 && AClientStyle.uiWidth(this.textRenderer, cut + "\u2026") > room) {
            cut = cut.substring(0, cut.length() - 1);
        }
        return cut + "\u2026";
    }

    private void drawBar(DrawContext context) {
        int visible = visibleRows();
        if (rows.size() <= visible) {
            return;
        }
        int top = listTop();
        int height = panelH - top - FOOT;
        int x = PANEL_W - PAD - BAR_W;
        AClientStyle.rounded(context, x, top + 2, BAR_W, height - 4, BAR_W / 2, 0x24FFFFFF);
        int thumb = Math.max(12, Math.round((height - 4) * (visible / (float) rows.size())));
        int travel = height - 4 - thumb;
        int offset = Math.round(travel * (scroll / (float) Math.max(1, rows.size() - visible)));
        AClientStyle.rounded(context, x, top + 2 + offset, BAR_W, thumb, BAR_W / 2, 0xFF35E3F0);
    }

    private void drawFoot(DrawContext context) {
        int y = panelH - FOOT + 10;
        String line = note.isEmpty() ? footer() : note;
        String back = "Esc - back";
        int backW = Math.round(AClientStyle.uiWidth(this.textRenderer, back) * 1.05f);
        AClientStyle.uiTextScaled(context, this.textRenderer,
                fit(line, Math.round((PANEL_W - PAD * 2 - backW - 12) / 1.05f)),
                PAD, y, 1.05f, AClientStyle.MUTED);
        AClientStyle.uiTextScaled(context, this.textRenderer, back,
                PANEL_W - PAD - backW, y, 1.05f, AClientStyle.MUTED);
    }

    private int rowAt(double mouseX, double mouseY) {
        int mx = (int) Math.round((mouseX - originX) / uiScale);
        int my = (int) Math.round((mouseY - originY) / uiScale);
        if (mx < PAD || mx >= PANEL_W - PAD) {
            return -1;
        }
        for (int i = scroll; i < rows.size() && inList(i); i++) {
            int y = rowY(i);
            if (my >= y && my < y + ROW_H) {
                return i;
            }
        }
        return -1;
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            int index = rowAt(click.x(), click.y());
            if (index >= 0) {
                selected = index;
                activate(index);
                return true;
            }
        }
        return super.mouseClicked(click, doubled);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        if (rows.size() > visibleRows()) {
            scroll -= (int) Math.signum(vertical);
            scroll = Math.max(0, Math.min(scroll, rows.size() - visibleRows()));
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontal, vertical);
    }

    private void activate(int index) {
        click();
        Row row = rows.get(index);
        note = "";
        if (row.action != null) {
            row.action.run();
        }
        layout();
        clampScroll();
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        int key = input.key();
        if (key == 256) {
            close();
            return true;
        }
        if (!rows.isEmpty()) {
            if (key == 258 || key == 264 || key == 265) {
                boolean back = key == 265 || (key == 258 && (input.modifiers() & 1) != 0);
                selected = back ? (selected <= 0 ? rows.size() - 1 : selected - 1)
                        : (selected + 1) % rows.size();
                hover();
                clampScroll();
                return true;
            }
            if (key == 257 || key == 335 || key == 32) {
                activate(selected);
                return true;
            }
        }
        return super.keyPressed(input);
    }
}
