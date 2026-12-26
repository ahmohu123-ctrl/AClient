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
 * A card of rows in the pause card's own style: the mark and the screen's name at the
 * top, one row per thing with an icon on the left and a note on the right, a foot line,
 * and a scrollbar when the list is taller than the card.
 *
 * The keys are the title screen's, so anything that can drive that screen can drive
 * these: Tab and Shift+Tab move, Enter or Space acts, Escape goes back. The wheel
 * scrolls, and the selection always stays inside the part of the list that is showing.
 */
public abstract class AClientListScreen extends Screen {
    protected static final int PANEL_W = 268;
    protected static final int PAD = AClientMetrics.INSET;
    protected static final int HEADER = 50;
    protected static final int ROW_H = AClientMetrics.ROW_H;
    protected static final int GAP = AClientMetrics.GAP;
    protected static final int FOOT = 26;
    private static final int BAR_W = 3;

    /** One row: what it says, what its note says, and what it does. */
    protected static final class Row {
        final String label;
        final String note;
        final int icon;
        final int noteColour;
        final Runnable action;

        protected Row(String label, String note, int icon, int noteColour, Runnable action) {
            this.label = label;
            this.note = note;
            this.icon = icon;
            this.noteColour = noteColour;
            this.action = action;
        }
    }

    protected final Screen parent;
    protected final List<Row> rows = new ArrayList<>();
    protected String note = "";
    protected int selected;
    protected int scroll;
    protected int hovered = -1;

    private int originX;
    private int originY;
    private int panelH;
    private float uiScale = 1f;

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

    protected int visibleRows() {
        int room = panelH - HEADER - FOOT;
        return Math.max(1, (room + GAP) / (ROW_H + GAP));
    }

    @Override
    protected void init() {
        refresh();
        if (selected >= rows.size()) {
            selected = Math.max(0, rows.size() - 1);
        }
        // The card is as tall as its list, and no taller than the window: a long list
        // scrolls inside the card rather than running off the screen.
        int wanted = HEADER + FOOT + Math.max(1, Math.min(rows.size(), 12)) * (ROW_H + GAP);
        panelH = Math.min(wanted, Math.max(HEADER + FOOT + ROW_H, Math.round(this.height * 0.92f)));
        uiScale = Math.min(1f, Math.min((this.height * 0.92f) / panelH, (this.width * 0.62f) / PANEL_W));
        originX = Math.round((this.width - PANEL_W * uiScale) / 2f);
        originY = Math.round((this.height - panelH * uiScale) / 2f);
        clampScroll();
        AClientHud.log(title() + " opened with " + rows.size() + " rows");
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
        if (scroll > most) {
            scroll = most;
        }
        if (scroll < 0) {
            scroll = 0;
        }
    }

    /** The row's top edge in card units, or a value outside the list when it is scrolled away. */
    private int rowY(int index) {
        return HEADER + 2 + (index - scroll) * (ROW_H + GAP);
    }

    private boolean inList(int index) {
        int y = rowY(index);
        return index >= scroll && y + ROW_H <= panelH - FOOT + 2;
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

        int mx = Math.round((mouseX - originX) / uiScale);
        int my = Math.round((mouseY - originY) / uiScale);

        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.translate(originX, originY);
        matrices.scale(uiScale, uiScale);

        AClientStyle.rounded(context, 0, 0, PANEL_W, panelH, AClientMetrics.RADIUS, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, 0, 0, PANEL_W, panelH, AClientMetrics.RADIUS);

        drawHeader(context);

        int listTop = HEADER + 2;
        int listH = panelH - HEADER - FOOT;
        int sx = originX + Math.round(PAD * uiScale);
        int sw = Math.round((PANEL_W - PAD * 2) * uiScale);
        int sy = originY + Math.round(listTop * uiScale);
        int sh = Math.round(listH * uiScale);
        context.enableScissor(sx, sy, sx + sw, sy + sh);

        int under = -1;
        for (int i = 0; i < rows.size(); i++) {
            if (!inList(i)) {
                continue;
            }
            int y = rowY(i);
            boolean hot = mx >= PAD && mx < PANEL_W - PAD && my >= y && my < y + ROW_H;
            if (hot) {
                under = i;
            }
            drawRow(context, rows.get(i), y, i == selected, hot);
        }
        context.disableScissor();

        if (under >= 0 && under != hovered) {
            hover();
        }
        hovered = under;

        drawBar(context, listTop, listH);
        drawFoot(context);

        matrices.popMatrix();
    }

    private void drawHeader(DrawContext context) {
        AClientStyle.mark(context, PAD, PAD - 2, 15);
        AClientStyle.uiText(context, this.textRenderer, title(), PAD + 21, PAD - 3, AClientStyle.TEXT);
        String sub = subtitle();
        if (!sub.isEmpty()) {
            AClientStyle.uiText(context, this.textRenderer, sub, PAD + 21, PAD + 8, AClientStyle.MUTED);
        }
        // The count sits on the right of the header, the way the launcher's lists do.
        String count = rows.size() + "";
        int countW = AClientStyle.uiWidth(this.textRenderer, count);
        AClientStyle.uiText(context, this.textRenderer, count,
                PANEL_W - PAD - countW, PAD + 2, AClientStyle.ACCENT);
        context.fill(PAD, HEADER - 4, PANEL_W - PAD, HEADER - 3, 0x33FFFFFF);
    }

    private void drawRow(DrawContext context, Row row, int y, boolean focused, boolean hot) {
        int x = PAD;
        int w = PANEL_W - PAD * 2;
        boolean lit = focused || hot;
        AClientStyle.rounded(context, x, y, w, ROW_H, AClientMetrics.ROW_RADIUS,
                lit ? AClientStyle.ROW_HOT : AClientStyle.ROW);
        AClientStyle.roundedBorder(context, x, y, w, ROW_H, AClientMetrics.ROW_RADIUS,
                lit ? AClientStyle.ACCENT : AClientStyle.EDGE);

        // The row's own state: a lit row lights its mark, a plain one keeps the accent.
        AClientStyle.icon(context, row.icon, x + 8, y + (ROW_H - 13) / 2, 13,
                lit ? 0xFFF4FAFF : 0xFF35E3F0);

        int labelX = x + 27;
        int noteW = row.note.isEmpty() ? 0 : AClientStyle.uiWidth(this.textRenderer, row.note);
        int noteX = x + w - 8 - noteW;
        int room = noteX - 6 - labelX;
        String label = fit(row.label, room);
        AClientStyle.uiText(context, this.textRenderer, label, labelX, y + (ROW_H - 7) / 2,
                lit ? AClientStyle.TEXT : 0xFFC9D8EC);
        if (!row.note.isEmpty()) {
            AClientStyle.uiText(context, this.textRenderer, row.note, noteX, y + (ROW_H - 7) / 2, row.noteColour);
        }
    }

    /** A label that keeps its whole word: it is cut with a full stop, never mid-letter. */
    private String fit(String text, int room) {
        if (room <= 0 || AClientStyle.uiWidth(this.textRenderer, text) <= room) {
            return text;
        }
        String cut = text;
        while (cut.length() > 1 && AClientStyle.uiWidth(this.textRenderer, cut + "\u2026") > room) {
            cut = cut.substring(0, cut.length() - 1);
        }
        return cut + "\u2026";
    }

    private void drawBar(DrawContext context, int listTop, int listH) {
        int visible = visibleRows();
        if (rows.size() <= visible) {
            return;
        }
        int x = PANEL_W - PAD - BAR_W;
        AClientStyle.rounded(context, x, listTop + 2, BAR_W, listH - 6, BAR_W / 2, 0x24FFFFFF);
        int thumb = Math.max(10, Math.round((listH - 6) * (visible / (float) rows.size())));
        int travel = listH - 6 - thumb;
        int offset = Math.round(travel * (scroll / (float) Math.max(1, rows.size() - visible)));
        AClientStyle.rounded(context, x, listTop + 2 + offset, BAR_W, thumb, BAR_W / 2, 0xFF35E3F0);
    }

    private void drawFoot(DrawContext context) {
        int y = panelH - FOOT + 4;
        String line = note.isEmpty() ? footer() : note;
        String back = "Esc - back";
        int backW = AClientStyle.uiWidth(this.textRenderer, back);
        AClientStyle.uiText(context, this.textRenderer, fit(line, PANEL_W - PAD * 2 - backW - 10),
                PAD, y + 8, AClientStyle.MUTED);
        AClientStyle.uiText(context, this.textRenderer, back, PANEL_W - PAD - backW, y + 8, AClientStyle.MUTED);
    }

    private int rowAt(double mouseX, double mouseY) {
        int mx = (int) Math.round((mouseX - originX) / uiScale);
        int my = (int) Math.round((mouseY - originY) / uiScale);
        if (mx < PAD || mx >= PANEL_W - PAD) {
            return -1;
        }
        for (int i = 0; i < rows.size(); i++) {
            if (!inList(i)) {
                continue;
            }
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
            if (scroll < 0) {
                scroll = 0;
            }
            int most = Math.max(0, rows.size() - visibleRows());
            if (scroll > most) {
                scroll = most;
            }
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
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        int key = input.key();
        if (key == 256) {
            close();
            return true;
        }
        if (!rows.isEmpty()) {
            if (key == 258) {
                boolean back = (input.modifiers() & 1) != 0;
                selected = back ? (selected <= 0 ? rows.size() - 1 : selected - 1)
                        : (selected + 1) % rows.size();
                hover();
                clampScroll();
                return true;
            }
            if (key == 264 || key == 265) {
                selected = key == 265 ? (selected <= 0 ? rows.size() - 1 : selected - 1)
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
