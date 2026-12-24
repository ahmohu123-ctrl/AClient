package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.gui.screen.advancement.AdvancementsScreen;
import net.minecraft.client.gui.screen.multiplayer.MultiplayerScreen;
import net.minecraft.client.gui.screen.option.OptionsScreen;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * AClient's pause menu inside the game.
 *
 * It is drawn from the launcher's own tokens - the glass card, the gradient edge, the
 * type sizes and the row grid are the ones the launcher's screens use - because it is
 * the same product, not a dialog that happens to be called AClient. The game behind it
 * is blurred by the game's own blur pass, so the panel sits on the world rather than on
 * a flat scrim.
 *
 * Every row does the thing it says: Resume returns to the world, AClient Settings and
 * the Optimizer open AClient's own panels, the four tiles open the game's own screens,
 * and Disconnect leaves the world.
 */
public class AClientPauseScreen extends Screen {
    private static final int PANEL_W = 224;
    private static final int ROW_H = 22;
    private static final int GAP = 4;
    private static final int HEADER = 34;
    private static final int PAD = 12;
    private static final int FOOTER = 14;

    private static final int KIND_RESUME = 0;
    private static final int KIND_ROW = 1;
    private static final int KIND_OPTIMIZER = 2;
    private static final int KIND_TILE = 3;
    private static final int KIND_DANGER = 4;

    private final List<Item> items = new ArrayList<>();
    private int panelX;
    private int panelY;
    private int panelH;
    private int selected = -1;
    private int hovered = -1;

    private static final class Item {
        final String label;
        final int kind;
        final int icon;
        final Runnable action;
        int x;
        int y;
        int w;
        int h;
        boolean hot;

        Item(String label, int kind, int icon, Runnable action) {
            this.label = label;
            this.kind = kind;
            this.icon = icon;
            this.action = action;
        }

        boolean inside(double mx, double my) {
            return mx >= x && mx < x + w && my >= y && my < y + h;
        }
    }

    public AClientPauseScreen() {
        super(Text.literal("AClient"));
    }

    @Override
    protected void init() {
        items.clear();
        panelX = Math.max(10, (this.width - PANEL_W) / 2);
        panelH = Math.min(this.height - 12,
                PAD + HEADER + ROW_H * 3 + GAP * 2 + GAP + ROW_H * 2 + GAP + GAP + ROW_H + GAP + FOOTER + PAD);
        panelY = Math.max(6, (this.height - panelH) / 2);

        int x = panelX + PAD;
        int w = PANEL_W - PAD * 2;
        int y = panelY + PAD + HEADER;

        items.add(row("Resume", KIND_RESUME, AClientStyle.ICON_PLAY, x, y, w, this::resume));
        y += ROW_H + GAP;
        items.add(row("AClient Settings", KIND_ROW, AClientStyle.ICON_GEAR, x, y, w,
                () -> open(new AClientSettingsScreen(this))));
        y += ROW_H + GAP;
        items.add(row("AClient Optimizer", KIND_OPTIMIZER, AClientStyle.ICON_BOLT, x, y, w,
                () -> open(new AClientOptimizerScreen(this))));
        y += ROW_H + GAP;

        int tileW = (w - GAP) / 2;
        items.add(tile("Options", AClientStyle.ICON_SLIDERS, x, y, tileW,
                () -> open(new OptionsScreen(this, this.client.options))));
        items.add(tile("Mods", AClientStyle.ICON_MODS, x + tileW + GAP, y, tileW,
                () -> open(new AClientModsScreen(this))));
        y += ROW_H + GAP;
        items.add(tile("Servers", AClientStyle.ICON_GLOBE, x, y, tileW, this::leaveToServers));
        items.add(tile("Advancements", AClientStyle.ICON_TROPHY, x + tileW + GAP, y, tileW,
                this::openAdvancements));
        y += ROW_H + GAP;

        items.add(row("Disconnect", KIND_DANGER, AClientStyle.ICON_POWER, x, y, w, this::disconnect));

        selected = 0;
        AClientHud.log("AClient pause menu opened with " + items.size() + " rows");
    }

    private Item row(String label, int kind, int icon, int x, int y, int w, Runnable action) {
        Item item = new Item(label, kind, icon, action);
        item.x = x;
        item.y = y;
        item.w = w;
        item.h = ROW_H;
        return item;
    }

    private Item tile(String label, int icon, int x, int y, int w, Runnable action) {
        return row(label, KIND_TILE, icon, x, y, w, action);
    }

    private void open(Screen screen) {
        click();
        this.client.setScreen(screen);
    }

    private void resume() {
        click();
        close();
    }

    private void leaveToServers() {
        click();
        MinecraftClient client = MinecraftClient.getInstance();
        client.disconnect(new MultiplayerScreen(new TitleScreen()), false);
    }

    private void openAdvancements() {
        click();
        if (this.client.player != null && this.client.player.networkHandler != null) {
            this.client.setScreen(new AdvancementsScreen(this.client.player.networkHandler.getAdvancementHandler()));
        }
    }

    private void disconnect() {
        click();
        MinecraftClient.getInstance().disconnect(new TitleScreen(), false);
    }

    private void click() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 1.0F));
    }

    private void hover() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 0.32F));
    }

    @Override
    public void close() {
        MinecraftClient.getInstance().setScreen(null);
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
        context.fill(0, 0, this.width, this.height, 0x55040A12);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        // The background is not drawn here: the screen pipeline already calls
        // renderBackground once per frame, and that is where the blur happens. Calling
        // it here as well is what threw "Can only blur once per frame".
        AClientHud.readout(context, this.textRenderer);

        AClientStyle.rounded(context, panelX, panelY, PANEL_W, panelH, 10, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, panelX, panelY, PANEL_W, panelH, 10);

        int headY = panelY + PAD;
        AClientStyle.mark(context, panelX + PAD, headY + 2, 14);
        context.drawText(this.textRenderer, "ACLIENT", panelX + PAD + 21, headY + 1, AClientStyle.TEXT, false);
        context.drawText(this.textRenderer, "GAME PAUSED", panelX + PAD + 21, headY + 11, AClientStyle.MUTED, false);
        context.fill(panelX + PAD, headY + 25, panelX + PANEL_W - PAD, headY + 26, 0x1AFFFFFF);

        int under = -1;
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            item.hot = item.inside(mouseX, mouseY);
            if (item.hot) {
                under = i;
            }
            drawItem(context, item, i == selected);
        }
        if (under >= 0 && under != hovered) {
            hover();
        }
        hovered = under;

        String version = "v" + AClientCompanion.VERSION;
        int versionW = this.textRenderer.getWidth(version);
        context.drawText(this.textRenderer, version,
                panelX + PANEL_W - PAD - versionW, panelY + panelH - PAD - 8, AClientStyle.MUTED, false);
        context.drawText(this.textRenderer, "Tab - move   Enter - choose",
                panelX + PAD, panelY + panelH - PAD - 8, AClientStyle.MUTED, false);
    }

    private void drawItem(DrawContext context, Item item, boolean focused) {
        int x = item.x;
        int y = item.y;
        int w = item.w;
        int h = item.h;
        boolean hot = item.hot || focused;

        int fill;
        int border;
        int text;
        switch (item.kind) {
            case KIND_RESUME -> {
                // The primary action: the launcher's accent gradient, at row height.
                AClientStyle.gradientBar(context, x, y, w, h, 6,
                        hot ? 0xFF3AD9EC : AClientStyle.ACCENT, hot ? 0xFF9A63E8 : AClientStyle.VIOLET);
                AClientStyle.border(context, x, y, w, h, 6, hot ? AClientStyle.ACCENT_BRIGHT : 0x3329C9DF);
                AClientStyle.icon(context, item.icon, x + 9, y + (h - 10) / 2, 0xFF04121A);
                context.drawText(this.textRenderer, item.label, x + 26, y + (h - 8) / 2, 0xFF04121A, false);
                return;
            }
            case KIND_OPTIMIZER -> {
                fill = hot ? 0x2E29C9DF : 0x1A29C9DF;
                border = hot ? AClientStyle.ACCENT : 0x5529C9DF;
                text = AClientStyle.ACCENT_BRIGHT;
            }
            case KIND_DANGER -> {
                fill = hot ? 0x33E0576B : 0x14E0576B;
                border = hot ? 0xFFE0576B : 0x44E0576B;
                text = 0xFFF2A5B0;
            }
            default -> {
                fill = hot ? 0x24FFFFFF : 0x12FFFFFF;
                border = hot ? AClientStyle.ACCENT : 0x1FFFFFFF;
                text = AClientStyle.TEXT;
            }
        }

        AClientStyle.rounded(context, x, y, w, h, 6, fill);
        AClientStyle.border(context, x, y, w, h, 6, border);
        int iconColour = item.kind == KIND_DANGER ? 0xFFE0576B
                : item.kind == KIND_OPTIMIZER ? AClientStyle.ACCENT
                : hot ? AClientStyle.ACCENT_BRIGHT : AClientStyle.SOFT;
        AClientStyle.icon(context, item.icon, x + 9, y + (h - 10) / 2, iconColour);
        context.drawText(this.textRenderer, item.label, x + 26, y + (h - 8) / 2, text, false);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            for (Item item : items) {
                if (item.inside(click.x(), click.y())) {
                    selected = items.indexOf(item);
                    item.action.run();
                    return true;
                }
            }
        }
        return super.mouseClicked(click, doubled);
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        int keyCode = input.key();
        if (keyCode == 256) {
            resume();
            return true;
        }
        if (keyCode == 258) {
            boolean back = (input.modifiers() & 1) != 0;
            selected = back
                    ? (selected <= 0 ? items.size() - 1 : selected - 1)
                    : (selected + 1) % items.size();
            hover();
            return true;
        }
        if ((keyCode == 257 || keyCode == 335 || keyCode == 32) && selected >= 0 && selected < items.size()) {
            items.get(selected).action.run();
            return true;
        }
        return super.keyPressed(input);
    }
}
