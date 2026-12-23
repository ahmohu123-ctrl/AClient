package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.option.CloudRenderMode;
import net.minecraft.client.option.GameOptions;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.particle.ParticlesMode;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * The optimizer panel from his mockup: the frame-rate card, three one-click presets,
 * the toggle grid, and the boost button.
 *
 * Every number and every switch here is the game's own. The frame rate is the one the
 * game reports, the percentages are worked out from the frame rate measured before a
 * preset was applied and the one measured after, and each toggle reads and writes a
 * real vanilla option - the panel has no settings of its own to drift out of date.
 */
public class AClientOptimizerScreen extends Screen {
    private static final int PANEL_W = 340;
    private static final int HEADER = 46;
    private static final int PAD = 14;
    // Measured against the window at open time, so a small game window gets a smaller
    // panel rather than a panel with its bottom cut off.
    private int cardH = 46;
    private int labelH = 12;
    private int btnH = 22;
    private int toggleH = 28;
    private int footH = 26;
    private int gap = 6;

    private static final int PRESET_BALANCED = 0;
    private static final int PRESET_MAX_FPS = 1;
    private static final int PRESET_POTATO = 2;
    private static final String[] PRESET_NAMES = {"Balanced", "Max FPS", "Ultra Potato"};

    private static final int TOGGLE_ENTITY = 0;
    private static final int TOGGLE_PARTICLES = 1;
    private static final int TOGGLE_CHUNKS = 2;
    private static final int TOGGLE_CLOUDS = 3;
    private static final int TOGGLE_LIGHTING = 4;
    private static final String[] TOGGLE_NAMES = {
            "Entity Culling", "Particle Limiter", "Chunk Distance", "Clouds", "Smooth Lighting"};
    private static final String[] TOGGLE_NOTES = {
            "Entities drawn at 50% distance", "Particles set to minimal",
            "View distance held at 6 chunks", "Clouds turned off",
            "Smooth lighting turned off"};

    /** One focusable thing on the panel: a preset, a toggle, or one of the two footer buttons. */
    private static final class Item {
        final int kind;
        final int index;
        int x;
        int y;
        int w;
        int h;

        Item(int kind, int index) {
            this.kind = kind;
            this.index = index;
        }

        boolean inside(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    private static final int KIND_PRESET = 0;
    private static final int KIND_TOGGLE = 1;
    private static final int KIND_BACK = 2;
    private static final int KIND_BOOST = 3;

    private final Screen parent;
    private final List<Item> items = new ArrayList<>();
    private int panelX;
    private int panelY;
    private int panelH;

    private int preset = PRESET_MAX_FPS;
    private int focus = 4;
    private int hovered = -1;

    private int fpsBefore = -1;
    private int fpsAfter = -1;
    private long appliedAt = 0L;

    public AClientOptimizerScreen(Screen parent) {
        super(Text.literal("AClient Optimizer"));
        this.parent = parent;
    }

    private static GameOptions options() {
        return MinecraftClient.getInstance().options;
    }

    @Override
    protected void init() {
        items.clear();
        panelX = (this.width - PANEL_W) / 2;
        int avail = this.height - 8;
        cardH = 46; labelH = 12; btnH = 22; toggleH = 28; footH = 26; gap = 6;
        while (heightFor() > avail && (gap > 2 || toggleH > 18 || cardH > 30 || btnH > 16 || footH > 18)) {
            if (gap > 2) gap -= 1;
            else if (toggleH > 18) toggleH -= 1;
            else if (cardH > 30) cardH -= 2;
            else if (btnH > 16) btnH -= 1;
            else footH -= 1;
        }
        panelH = heightFor();
        panelY = Math.max(6, (this.height - panelH) / 2);

        int x = panelX + PAD;
        int w = PANEL_W - PAD * 2;

        int y = panelY + HEADER + cardH + gap + labelH;
        int btnW = (w - gap * 2) / 3;
        for (int i = 0; i < 3; i++) {
            Item item = new Item(KIND_PRESET, i);
            item.x = x + i * (btnW + gap);
            item.y = y;
            item.w = btnW;
            item.h = btnH;
            items.add(item);
        }

        y += btnH + gap + labelH;
        int colW = (w - gap) / 2;
        for (int i = 0; i < 5; i++) {
            Item item = new Item(KIND_TOGGLE, i);
            item.x = x + (i % 2) * (colW + gap);
            item.y = y + (i / 2) * (toggleH + gap);
            item.w = colW;
            item.h = toggleH;
            items.add(item);
        }

        y = panelY + panelH - 10 - footH;
        Item back = new Item(KIND_BACK, 0);
        back.x = x;
        back.y = y;
        back.w = 96;
        back.h = footH;
        items.add(back);

        Item boost = new Item(KIND_BOOST, 0);
        boost.w = 132;
        boost.h = footH;
        boost.x = panelX + PANEL_W - PAD - boost.w;
        boost.y = y;
        items.add(boost);

        // The panel opens on a fresh measurement, so a second visit never shows the
        // frame rate from the last one as if it were this one.
        fpsBefore = MinecraftClient.getInstance().getCurrentFps();
        fpsAfter = -1;
        appliedAt = 0L;
        focus = Math.min(focus, items.size() - 1);
        AClientHud.log("AClient optimizer panel opened");
    }

    private int heightFor() {
        return HEADER + cardH + gap + labelH + btnH + gap + labelH
                + toggleH * 3 + gap * 2 + gap + footH + 10;
    }

    /* ---- the real settings behind the toggles ---- */

    private boolean toggleOn(int index) {
        GameOptions o = options();
        switch (index) {
            case TOGGLE_ENTITY:
                return o.getEntityDistanceScaling().getValue() <= 0.51D;
            case TOGGLE_PARTICLES:
                return o.getParticles().getValue() == ParticlesMode.MINIMAL;
            case TOGGLE_CHUNKS:
                return o.getViewDistance().getValue() <= 6;
            case TOGGLE_CLOUDS:
                return o.getCloudRenderMode().getValue() == CloudRenderMode.OFF;
            case TOGGLE_LIGHTING:
                return !o.getAo().getValue();
            default:
                return false;
        }
    }

    private void flipToggle(int index) {
        GameOptions o = options();
        fpsBefore = MinecraftClient.getInstance().getCurrentFps();
        boolean on = !toggleOn(index);
        switch (index) {
            case TOGGLE_ENTITY:
                o.getEntityDistanceScaling().setValue(on ? 0.5D : 1.0D);
                break;
            case TOGGLE_PARTICLES:
                o.getParticles().setValue(on ? ParticlesMode.MINIMAL : ParticlesMode.ALL);
                break;
            case TOGGLE_CHUNKS:
                o.getViewDistance().setValue(on ? 6 : 12);
                break;
            case TOGGLE_CLOUDS:
                o.getCloudRenderMode().setValue(on ? CloudRenderMode.OFF : CloudRenderMode.FANCY);
                break;
            case TOGGLE_LIGHTING:
                o.getAo().setValue(!on);
                break;
            default:
                break;
        }
        markApplied();
    }

    /** Applies a preset: the same settings the toggles show, set together. */
    private void applyPreset(int index) {
        GameOptions o = options();
        fpsBefore = MinecraftClient.getInstance().getCurrentFps();
        preset = index;
        switch (index) {
            case PRESET_BALANCED:
                o.getViewDistance().setValue(12);
                o.getParticles().setValue(ParticlesMode.DECREASED);
                o.getCloudRenderMode().setValue(CloudRenderMode.FANCY);
                o.getEntityDistanceScaling().setValue(1.0D);
                o.getAo().setValue(true);
                break;
            case PRESET_MAX_FPS:
                o.getViewDistance().setValue(8);
                o.getParticles().setValue(ParticlesMode.DECREASED);
                o.getCloudRenderMode().setValue(CloudRenderMode.FAST);
                o.getEntityDistanceScaling().setValue(0.75D);
                o.getAo().setValue(true);
                break;
            case PRESET_POTATO:
                o.getViewDistance().setValue(4);
                o.getParticles().setValue(ParticlesMode.MINIMAL);
                o.getCloudRenderMode().setValue(CloudRenderMode.OFF);
                o.getEntityDistanceScaling().setValue(0.5D);
                o.getAo().setValue(false);
                break;
            default:
                break;
        }
        markApplied();
    }

    /**
     * The frame rate the game reports right now is the one before the change; two
     * seconds later the panel reads it again, so the boost line is a measurement and
     * not a claim.
     */
    private void markApplied() {
        fpsAfter = -1;
        appliedAt = System.currentTimeMillis();
    }

    private void click() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 1.0F));
    }

    private void hover() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 0.35F));
    }

    private void activate(Item item) {
        click();
        switch (item.kind) {
            case KIND_PRESET:
                applyPreset(item.index);
                break;
            case KIND_TOGGLE:
                flipToggle(item.index);
                break;
            case KIND_BOOST:
                applyPreset(preset);
                break;
            case KIND_BACK:
                close();
                break;
            default:
                break;
        }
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
        context.fill(0, 0, this.width, this.height, 0x88050B14);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        this.renderBackground(context, mouseX, mouseY, delta);

        if (fpsAfter < 0 && appliedAt > 0L && System.currentTimeMillis() - appliedAt > 2000L) {
            fpsAfter = MinecraftClient.getInstance().getCurrentFps();
        }

        AClientStyle.rounded(context, panelX, panelY, PANEL_W, panelH, 10, AClientStyle.CARD);
        AClientStyle.edge(context, panelX, panelY, PANEL_W, panelH, 10);

        // Header: the green bolt, the title, the one-line description.
        AClientStyle.bolt(context, panelX + PAD, panelY + 12, AClientStyle.GREEN);
        context.drawText(this.textRenderer, "ACLIENT OPTIMIZER", panelX + PAD + 18, panelY + 12, AClientStyle.GREEN, false);
        context.drawText(this.textRenderer, "One-click performance tuner & FPS booster",
                panelX + PAD + 18, panelY + 24, AClientStyle.MUTED, false);

        drawBoostCard(context);

        int x = panelX + PAD;
        int w = PANEL_W - PAD * 2;
        int y = panelY + HEADER + cardH + gap;
        context.drawText(this.textRenderer, "One-Click Presets", x, y, AClientStyle.MUTED, false);
        y += labelH;

        hovered = -1;
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.inside(mouseX, mouseY)) {
                hovered = i;
            }
        }
        if (hovered >= 0 && hovered != focus) {
            focus = hovered;
            hover();
        }

        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind == KIND_PRESET) {
                drawPreset(context, item, i == focus);
            }
        }

        y += btnH + gap;
        context.drawText(this.textRenderer, "Smart Optimization Toggle", x, y, AClientStyle.MUTED, false);

        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind == KIND_TOGGLE) {
                drawToggle(context, item, i == focus);
            }
        }

        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind == KIND_BACK) {
                drawButton(context, item, "Back to Pause", AClientStyle.ROW,
                        i == focus ? AClientStyle.CYAN : AClientStyle.EDGE, AClientStyle.TEXT);
            } else if (item.kind == KIND_BOOST) {
                drawBoost(context, item, i == focus);
            }
        }

        AClientStyle.centred(context, this.textRenderer, "Tab - move   Enter - choose   Esc - back",
                panelX, PANEL_W, panelY + panelH - 8, AClientStyle.MUTED);
    }

    private void drawBoostCard(DrawContext context) {
        int x = panelX + PAD;
        int y = panelY + HEADER;
        int w = PANEL_W - PAD * 2;
        AClientStyle.rounded(context, x, y, w, cardH, 8, 0xFF12271F);
        AClientStyle.border(context, x, y, w, cardH, 8, 0xFF1F4A36);

        // The gauge: a row of ticks that rises and falls, kept inside the card whatever
        // height the card ended up with.
        int gx = x + 10;
        int base = y + cardH - 8;
        int tallest = Math.max(6, cardH - 22);
        for (int i = 0; i < 9; i++) {
            int h = 4 + (i < 5 ? i : 8 - i) * tallest / 10;
            context.fill(gx + i * 3, base - h, gx + i * 3 + 2, base, i < 6 ? AClientStyle.GREEN : 0xFF1F4A36);
        }

        int now = MinecraftClient.getInstance().getCurrentFps();
        String headline;
        String detail;
        if (fpsAfter > 0 && fpsBefore > 0) {
            int delta = fpsAfter - fpsBefore;
            String percent = fpsBefore <= 0 ? ""
                    : (delta >= 0 ? "  (+" : "  (") + Math.round(100.0F * delta / fpsBefore) + "%)";
            headline = "FPS BOOST: " + fpsBefore + " \u2192 " + fpsAfter + " FPS" + percent;
            detail = "Measured before and after this preset  \u2022  view distance "
                    + options().getViewDistance().getValue() + " chunks";
        } else if (appliedAt > 0L) {
            headline = "FPS: " + now + " FPS";
            detail = "Measuring the new frame rate\u2026";
        } else {
            headline = "FPS: " + now + " FPS";
            detail = "Apply a preset to compare before and after";
        }
        context.drawText(this.textRenderer, headline, x + 42, y + (cardH - 18) / 2, AClientStyle.TEXT, false);
        context.drawText(this.textRenderer, detail, x + 42, y + (cardH - 18) / 2 + 11, AClientStyle.MUTED, false);
    }

    private void drawPreset(DrawContext context, Item item, boolean focused) {
        boolean chosen = item.index == preset;
        int fill = chosen ? 0xFF143D2A : AClientStyle.ROW;
        int edge = chosen ? AClientStyle.GREEN : (focused ? AClientStyle.CYAN : AClientStyle.EDGE);
        AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 7, fill);
        AClientStyle.border(context, item.x, item.y, item.w, item.h, 7, edge);
        AClientStyle.centred(context, this.textRenderer, PRESET_NAMES[item.index],
                item.x, item.w, item.y + (item.h - 8) / 2, chosen ? AClientStyle.TEXT : 0xFFC9D8EC);
    }

    private void drawToggle(DrawContext context, Item item, boolean focused) {
        boolean on = toggleOn(item.index);
        AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 7, AClientStyle.ROW);
        AClientStyle.border(context, item.x, item.y, item.w, item.h, 7,
                focused ? AClientStyle.CYAN : AClientStyle.EDGE);
        context.drawText(this.textRenderer, TOGGLE_NAMES[item.index], item.x + 8, item.y + 5, AClientStyle.TEXT, false);
        context.drawText(this.textRenderer, TOGGLE_NOTES[item.index], item.x + 8, item.y + 15, AClientStyle.MUTED, false);

        int pillW = 26;
        int pillX = item.x + item.w - pillW - 7;
        int pillY = item.y + (item.h - 12) / 2;
        AClientStyle.rounded(context, pillX, pillY, pillW, 12, 6, on ? 0xFF1E6B45 : 0xFF2A3B52);
        AClientStyle.border(context, pillX, pillY, pillW, 12, 6, on ? AClientStyle.GREEN : AClientStyle.EDGE);
        AClientStyle.centred(context, this.textRenderer, on ? "ON" : "OFF", pillX, pillW, pillY + 2,
                on ? AClientStyle.GREEN : AClientStyle.MUTED);
    }

    private void drawButton(DrawContext context, Item item, String label, int fill, int edge, int text) {
        AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 7, fill);
        AClientStyle.border(context, item.x, item.y, item.w, item.h, 7, edge);
        AClientStyle.centred(context, this.textRenderer, label, item.x, item.w, item.y + (item.h - 8) / 2, text);
    }

    private void drawBoost(DrawContext context, Item item, boolean focused) {
        AClientStyle.gradientBar(context, item.x, item.y, item.w, item.h, 7, 0xFF2FE08A, 0xFF19C06F);
        AClientStyle.border(context, item.x, item.y, item.w, item.h, 7, focused ? AClientStyle.TEXT : 0xFF6CF0AE);
        AClientStyle.bolt(context, item.x + 12, item.y + 6, 0xFF06281A);
        context.drawText(this.textRenderer, "BOOST NOW", item.x + 30, item.y + 5, 0xFF06281A, false);
        context.drawText(this.textRenderer, fpsAfter > 0 ? "Applied" : "Ready to Optimize",
                item.x + 30, item.y + 15, 0xFF0B4A31, false);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            for (Item item : items) {
                if (item.inside(click.x(), click.y())) {
                    focus = items.indexOf(item);
                    activate(item);
                    return true;
                }
            }
        }
        return super.mouseClicked(click, doubled);
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        int key = input.key();
        if (key == 256) {
            close();
            return true;
        }
        if (key == 258) {
            focus = (focus + (input.modifiers() != 0 ? items.size() - 1 : 1)) % items.size();
            hover();
            return true;
        }
        if (key == 259 || key == 265 || key == 263) {
            focus = (focus + items.size() - 1) % items.size();
            hover();
            return true;
        }
        if (key == 262 || key == 264) {
            focus = (focus + 1) % items.size();
            hover();
            return true;
        }
        if (key == 257 || key == 32 || key == 335) {
            activate(items.get(focus));
            return true;
        }
        return super.keyPressed(input);
    }
}
