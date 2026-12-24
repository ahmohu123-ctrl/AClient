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
 * AClient's optimizer panel, drawn in the launcher's language: the same glass card and
 * gradient edge as the pause menu, a compact frame-rate card, the presets as one
 * segmented control, and the switches on a two-column grid.
 *
 * Every number here is the game's own. The frame rate is the one the game reports, the
 * change is measured before and after a preset is applied, and each switch reads and
 * writes a real vanilla option - the panel keeps no settings of its own that could
 * drift away from what the game is actually doing.
 */
public class AClientOptimizerScreen extends Screen {
    // His step-2 panel is 402 px wide in the reference, which is 210 units at the 1.91
    // screen pixels a unit gets - the same unit the pause card is built in, so the type
    // is the same size in both panels.
    private static final int PANEL_W = 280;
    private static final int PAD = 12;

    private static final int PRESET_BALANCED = 0;
    private static final int PRESET_MAX_FPS = 1;
    private static final int PRESET_POTATO = 2;
    private static final String[] PRESET_NAMES = {"Balanced", "Max FPS", "Ultra Potato"};

    private static final int TOGGLE_ENTITY = 0;
    private static final int TOGGLE_PARTICLES = 1;
    private static final int TOGGLE_CHUNKS = 2;
    private static final int TOGGLE_MEMORY = 3;
    private static final int TOGGLE_LIGHTING = 4;
    private static final String[] TOGGLE_NAMES = {
            "Smart entity culling", "Particle & weather", "Chunk optimizer",
            "Memory collector", "Lighting cache"};

    private static final int KIND_PRESET = 0;
    private static final int KIND_TOGGLE = 1;
    private static final int KIND_BACK = 2;
    private static final int KIND_BOOST = 3;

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

    private final Screen parent;
    private final List<Item> items = new ArrayList<>();
    // Laid out in the panel's own units and scaled to the window, so a small GUI space
    // shrinks the whole panel instead of running it off the screen edges.
    private int panelX;
    private int panelY;
    private int panelH;
    private int originX;
    private int originY;
    private float uiScale = 1f;

    private int headerH = 26;
    private int cardH = 38;
    private int labelH = 9;
    private int segH = 18;
    private int toggleH = 30;
    private int footH = 18;
    private int gap = 5;

    private int preset = PRESET_MAX_FPS;
    private int focus = 0;
    private int hovered = -1;

    // The game reports one frame rate per second; the card keeps the last few and reports
    // how far they moved, which is a measurement rather than a word like "smooth".
    private final int[] fpsSamples = new int[6];
    private int fpsSampleCount = 0;
    private int fpsSampleIndex = 0;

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

    private int heightFor() {
        return PAD + headerH + gap + cardH + gap + labelH + segH + gap + labelH
                + toggleH * 3 + gap * 2 + gap + footH + PAD;
    }

    @Override
    protected void init() {
        items.clear();
        int avail = this.height - 10;
        headerH = 26;
        cardH = 38;
        labelH = 9;
        segH = 18;
        toggleH = 30;
        footH = 18;
        gap = 5;
        while (heightFor() > avail && (gap > 2 || toggleH > 18 || cardH > 26 || segH > 14 || footH > 14)) {
            if (gap > 2) {
                gap -= 1;
            } else if (toggleH > 18) {
                toggleH -= 1;
            } else if (cardH > 26) {
                cardH -= 2;
            } else if (segH > 14) {
                segH -= 1;
            } else {
                footH -= 1;
            }
        }
        panelH = heightFor();
        // His panel's share of the window's width, not whatever the layout happens to
        // need: 66%, measured off his drawing, with the height as the only other bound.
        uiScale = Math.min((this.width * AClientMetrics.PANEL_SHARE) / PANEL_W,
                (this.height - 16f) / panelH);
        originX = Math.round((this.width - PANEL_W * uiScale) / 2f);
        originY = Math.round((this.height - panelH * uiScale) / 2f);
        panelX = 0;
        panelY = 0;

        int x = panelX + PAD;
        int w = PANEL_W - PAD * 2;
        int y = panelY + PAD + headerH + gap + cardH + gap + labelH;

        int segW = w / 3;
        for (int i = 0; i < 3; i++) {
            Item item = new Item(KIND_PRESET, i);
            item.x = x + i * segW;
            item.y = y;
            item.w = segW;
            item.h = segH;
            items.add(item);
        }

        y += segH + gap + labelH;
        int colW = (w - gap) / 2;
        for (int i = 0; i < 5; i++) {
            Item item = new Item(KIND_TOGGLE, i);
            item.x = x + (i % 2) * (colW + gap);
            item.y = y + (i / 2) * (toggleH + gap);
            item.w = colW;
            item.h = toggleH;
            items.add(item);
        }

        y = panelY + panelH - PAD - footH;
        Item back = new Item(KIND_BACK, 0);
        back.x = x;
        back.y = y;
        back.w = 112;
        back.h = footH;
        items.add(back);

        Item boost = new Item(KIND_BOOST, 0);
        boost.w = 108;
        boost.h = footH;
        boost.x = panelX + PANEL_W - PAD - boost.w;
        boost.y = y;
        items.add(boost);

        // A fresh measurement every time the panel opens, so a second visit never shows
        // the frame rate from the last one as if it were this one.
        fpsBefore = MinecraftClient.getInstance().getCurrentFps();
        fpsAfter = -1;
        appliedAt = 0L;
        focus = Math.min(focus, items.size() - 1);
        AClientHud.log("AClient optimizer panel opened");
    }

    /* ---- the real settings behind the switches ---- */

    private boolean toggleOn(int index) {
        GameOptions o = options();
        switch (index) {
            case TOGGLE_ENTITY:
                return AClientOptimizations.entityCulling();
            case TOGGLE_PARTICLES:
                return o.getParticles().getValue() == ParticlesMode.MINIMAL;
            case TOGGLE_CHUNKS:
                return o.getViewDistance().getValue() <= 6;
            case TOGGLE_MEMORY:
                return !AClientOptimizations.collection().isEmpty();
            case TOGGLE_LIGHTING:
                return AClientLightCache.enabled();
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
                AClientOptimizations.setEntityCulling(on);
                break;
            case TOGGLE_PARTICLES:
                o.getParticles().setValue(on ? ParticlesMode.MINIMAL : ParticlesMode.ALL);
                AClientOptimizations.setWeatherLimiter(on);
                break;
            case TOGGLE_CHUNKS:
                o.getViewDistance().setValue(on ? 6 : 12);
                break;
            case TOGGLE_MEMORY:
                if (on) {
                    AClientOptimizations.collect();
                }
                break;
            case TOGGLE_LIGHTING:
                // The dynamic lighting cache: the lightmap texture is kept while the
                // light inputs are unchanged, and the panel reports the skips it made.
                AClientLightCache.setEnabled(on);
                break;
            default:
                break;
        }
        markApplied();
    }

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
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 0.32F));
    }

    private void activate(Item item) {
        click();
        switch (item.kind) {
            case KIND_PRESET:
                applyPreset(item.index);
                break;
            case KIND_TOGGLE:
                flipToggle(item.index);
                AClientHud.log("AClient optimizer: " + TOGGLE_NAMES[item.index] + " "
                        + (toggleOn(item.index) ? "on" : "off"));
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
        // The counters go to the game's log on the way out, so the proof that a switch
        // did something is a number in the log and not a picture of a switch.
        AClientHud.log("AClient optimizer: " + AClientOptimizations.culled() + " entities culled, "
                + AClientOptimizations.weatherFrames() + " weather frames skipped, "
                + AClientLightCache.skipped() + " lightmap rebuilds skipped, heap "
                + (AClientOptimizations.collection().isEmpty() ? "not collected" : AClientOptimizations.collection()));
        MinecraftClient.getInstance().setScreen(this.parent);
    }

    @Override
    public boolean shouldPause() {
        return true;
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        // The game's own background pass: it blurs the world behind the screen and lays
        // its own wash over it. It is called through super, once per frame - the blur
        // itself may only happen once a frame, and doing it here as well crashed the
        // render with "Can only blur once per frame".
        super.renderBackground(context, mouseX, mouseY, delta);
        context.fill(0, 0, this.width, this.height, 0x66040A12);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        // The background is not drawn here: the screen pipeline already calls
        // renderBackground once per frame, and that is where the blur happens. Calling
        // it here as well is what threw "Can only blur once per frame".
        if (fpsAfter < 0 && appliedAt > 0L && System.currentTimeMillis() - appliedAt > 2000L) {
            fpsAfter = MinecraftClient.getInstance().getCurrentFps();
        }

        int mx = Math.round((mouseX - originX) / uiScale);
        int my = Math.round((mouseY - originY) / uiScale);

        var matrices = context.getMatrices();
        matrices.pushMatrix();
        matrices.translate(originX, originY);
        matrices.scale(uiScale, uiScale);

        AClientStyle.rounded(context, panelX, panelY, PANEL_W, panelH, 10, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, panelX, panelY, PANEL_W, panelH, 10);

        int headY = panelY + PAD;
        AClientStyle.icon(context, AClientStyle.ICON_BOLT, panelX + PAD, headY + 1, 14, AClientStyle.ACCENT);
        AClientStyle.uiText(context, this.textRenderer, "ACLIENT OPTIMIZER", panelX + PAD + 16, headY + 1, AClientStyle.TEXT);
        AClientStyle.uiText(context, this.textRenderer, "One-click performance tuner & FPS booster",
                panelX + PAD + 16, headY + 11, AClientStyle.MUTED);
        context.fill(panelX + PAD, headY + headerH - 4, panelX + PANEL_W - PAD, headY + headerH - 3, 0x1AFFFFFF);

        drawCard(context);

        int x = panelX + PAD;
        int w = PANEL_W - PAD * 2;
        int y = panelY + PAD + headerH + gap + cardH + gap;
        AClientStyle.uiText(context, this.textRenderer, "ONE-CLICK PRESETS", x, y, AClientStyle.MUTED);
        y += labelH;

        hovered = -1;
        for (int i = 0; i < items.size(); i++) {
            if (items.get(i).inside(mx, my)) {
                hovered = i;
            }
        }
        if (hovered >= 0 && hovered != focus) {
            focus = hovered;
            hover();
        }

        drawSegmented(context);
        y += segH + gap;
        AClientStyle.uiText(context, this.textRenderer, "SMART OPTIMIZATION TOGGLE", x, y, AClientStyle.MUTED);

        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind == KIND_TOGGLE) {
                drawToggle(context, item, i == focus);
            }
        }
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind == KIND_BACK) {
                drawButton(context, item, "Back to pause", i == focus, false);
            } else if (item.kind == KIND_BOOST) {
                drawButton(context, item, "Boost now", i == focus, true);
            }
        }

        matrices.popMatrix();
    }

    /** The frame rate's spread over the samples we hold, as a percentage of the mean. */
    private int variation() {
        if (fpsSampleCount < 2) {
            return -1;
        }
        int low = Integer.MAX_VALUE;
        int high = 0;
        int total = 0;
        for (int i = 0; i < fpsSampleCount; i++) {
            int value = fpsSamples[i];
            low = Math.min(low, value);
            high = Math.max(high, value);
            total += value;
        }
        int mean = total / fpsSampleCount;
        return mean <= 0 ? -1 : Math.round(100f * (high - low) / mean);
    }

    private void sampleFps() {
        int now = MinecraftClient.getInstance().getCurrentFps();
        fpsSamples[fpsSampleIndex] = now;
        fpsSampleIndex = (fpsSampleIndex + 1) % fpsSamples.length;
        if (fpsSampleCount < fpsSamples.length) {
            fpsSampleCount++;
        }
    }

    private void drawCard(DrawContext context) {
        int x = panelX + PAD;
        int y = panelY + PAD + headerH + gap;
        int w = PANEL_W - PAD * 2;
        AClientStyle.rounded(context, x, y, w, cardH, 7, AClientStyle.CARD_SOLID);
        AClientStyle.border(context, x, y, w, cardH, 7, 0x1FFFFFFF);

        sampleFps();
        int shown = fpsAfter > 0 ? fpsAfter : MinecraftClient.getInstance().getCurrentFps();

        // His card: the gauge on the left with its needle, the boost line to the right of
        // it, and the current frame rate under that. There is no number inside the gauge
        // in his drawing - the numbers live in the line, the after figure in his green.
        AClientStyle.speedo(context, x + 9, y + 7, 24, Math.min(1f, shown / 60f));

        int textX = x + 42;
        int textW = w - 42 - 8;
        boolean measured = fpsAfter > 0 && fpsBefore > 0;
        if (measured) {
            int delta = fpsAfter - fpsBefore;
            // A percentage off two readings on a machine with no graphics card is noise
            // dressed as a result. It is printed only when the sample can carry it: the
            // frame rate has to be high enough that a few frames are not the whole story,
            // and the panel has to have seen enough samples to know the frame rate holds.
            boolean carries = fpsBefore >= 30 && fpsSampleCount >= 3;
            String percent = (delta >= 0 ? "+" : "") + Math.round(100.0F * delta / fpsBefore) + "%";
            String head = "FPS BOOST: " + fpsBefore + " \u2192 ";
            String tail = carries ? fpsAfter + " FPS (" + percent + ")" : fpsAfter + " FPS";
            AClientStyle.uiText(context, this.textRenderer, head, textX, y + 9, AClientStyle.TEXT);
            int headW = AClientStyle.uiWidth(this.textRenderer, head);
            AClientStyle.uiText(context, this.textRenderer, tail, textX + headW, y + 9, AClientStyle.GREEN);
        } else {
            AClientStyle.uiText(context, this.textRenderer,
                    appliedAt > 0L ? "measuring the new frame rate\u2026" : "apply a preset to compare before and after",
                    textX, y + 9, AClientStyle.TEXT);
        }
        int spread = variation();
        String note = "Current: " + shown + " FPS";
        if (spread >= 0) {
            note += " \u00b7 varied " + spread + "% over the last samples";
        }
        AClientStyle.uiText(context, this.textRenderer,
                AClientStyle.uiWidth(this.textRenderer, note) > textW
                        ? "Current: " + shown + " FPS" : note,
                textX, y + 21, AClientStyle.MUTED);
    }

    private void drawSegmented(DrawContext context) {
        Item first = null;
        int totalW = 0;
        for (Item item : items) {
            if (item.kind == KIND_PRESET) {
                if (first == null) {
                    first = item;
                }
                totalW = item.x + item.w - first.x;
            }
        }
        if (first == null) {
            return;
        }
        AClientStyle.rounded(context, first.x, first.y, totalW, first.h, 6, 0x14FFFFFF);
        AClientStyle.border(context, first.x, first.y, totalW, first.h, 6, 0x1FFFFFFF);

        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            if (item.kind != KIND_PRESET) {
                continue;
            }
            boolean chosen = item.index == preset;
            boolean focused = i == focus;
            if (chosen) {
                // His chosen preset is his green with white lettering, not an accent tint.
                AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 6, 0xFF0F4A31);
                AClientStyle.border(context, item.x, item.y, item.w, item.h, 6, 0xFF3CE58B);
            } else if (focused) {
                AClientStyle.border(context, item.x, item.y, item.w, item.h, 6, 0x8829C9DF);
            }
            AClientStyle.centred(context, this.textRenderer, PRESET_NAMES[item.index],
                    item.x, item.w, item.y + (item.h - 8) / 2,
                    chosen ? 0xFFFFFFFF : AClientStyle.SOFT);
        }
    }

    /**
     * What the row actually did, measured. A switch that is on has a number here; a
     * switch that is off says what it would do, in the same words its mechanism uses.
     */
    private String noteFor(int index) {
        switch (index) {
            case TOGGLE_ENTITY:
                return AClientOptimizations.entityCulling()
                        ? AClientOptimizations.culled() + " skipped"
                        : "Culls past 48 blocks";
            case TOGGLE_PARTICLES:
                return AClientOptimizations.weatherLimiter()
                        ? AClientOptimizations.weatherFrames() + " frames skipped"
                        : "No rain or snow pass";
            case TOGGLE_CHUNKS:
                return "View distance " + options().getViewDistance().getValue();
            case TOGGLE_MEMORY:
                return AClientOptimizations.collection().isEmpty()
                        ? "Frees unused RAM"
                        : AClientOptimizations.collection();
            default:
                return AClientLightCache.enabled()
                        ? AClientLightCache.skipped() + " rebuilds skipped"
                        : "Reuses the lightmap";
        }
    }

    private void drawToggle(DrawContext context, Item item, boolean focused) {
        boolean on = toggleOn(item.index);
        AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 6,
                focused ? 0x24FFFFFF : 0x10FFFFFF);
        AClientStyle.roundedBorder(context, item.x, item.y, item.w, item.h, 6,
                focused ? AClientStyle.ACCENT : 0x1AFFFFFF);
        AClientStyle.uiText(context, this.textRenderer, TOGGLE_NAMES[item.index],
                item.x + 8, item.y + 5, AClientStyle.TEXT);
        AClientStyle.uiText(context, this.textRenderer, noteFor(item.index),
                item.x + 8, item.y + 14, AClientStyle.MUTED);
        // The switch owns the right of the row; the words stop before it.
        AClientStyle.toggleSwitch(context, item.x + item.w - 30, item.y + (item.h - 12) / 2, on);
    }

    private void drawButton(DrawContext context, Item item, String label, boolean focused, boolean primary) {
        if (primary) {
            AClientStyle.gradientBar(context, item.x, item.y, item.w, item.h, 6,
                    focused ? 0xFF3AD9EC : AClientStyle.ACCENT, focused ? 0xFF9A63E8 : AClientStyle.VIOLET);
            AClientStyle.border(context, item.x, item.y, item.w, item.h, 6,
                    focused ? AClientStyle.ACCENT_BRIGHT : 0x3329C9DF);
            AClientStyle.centred(context, this.textRenderer, label, item.x, item.w,
                    item.y + (item.h - 8) / 2, 0xFF04121A);
            return;
        }
        AClientStyle.rounded(context, item.x, item.y, item.w, item.h, 6, focused ? 0x24FFFFFF : 0x12FFFFFF);
        AClientStyle.border(context, item.x, item.y, item.w, item.h, 6,
                focused ? AClientStyle.ACCENT : 0x1FFFFFFF);
        AClientStyle.centred(context, this.textRenderer, label, item.x, item.w,
                item.y + (item.h - 8) / 2, AClientStyle.TEXT);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            for (Item item : items) {
                if (item.inside((int) Math.round((click.x() - originX) / uiScale),
                        (int) Math.round((click.y() - originY) / uiScale))) {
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
