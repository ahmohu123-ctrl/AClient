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
 * The layout is the one in his reference: a narrow glass card with the mark and the
 * wordmark at the top, a rule under the header, Resume as the accent gradient, the two
 * AClient panels as rows, four tiles with the icon above the label, Disconnect in red
 * and the version centred at the foot. Every number here is the reference's own
 * proportion at the game's GUI scale, not a size picked to look nice.
 *
 * Every row does the thing it says: Resume returns to the world, the two AClient rows
 * open AClient's own panels, the four tiles open the game's own screens, and Disconnect
 * leaves the world.
 */
public class AClientPauseScreen extends Screen {
    // The reference card is 272 of a 1344 wide canvas, rows are 6% of the card height.
    // At 1280x720 the game's GUI space is 640x360, so these are that card at that size.
    // Measured off his reference at its own GUI scale: a 133 wide card, 17 tall rows with
    // a 3 gap, 26 tall tiles in a tight 2x2, a 50 tall header and a 14 footer.
    // Measured off his 37740 in pixels, then divided by the 1.91 screen pixels his
    // card gets per unit: card 273 x 449 px (ratio 0.608), rows inset 19 px from each
    // side, row height 39 px, tiles 46 px, the gaps between them 7 px.
    private static final int PANEL_W = AClientMetrics.CARD_W;
    private static final int PAD = AClientMetrics.INSET;
    private static final int HEADER = 66;
    private static final int ROW_H = AClientMetrics.ROW_H;
    private static final int TILE_H = 32;
    private static final int GAP = AClientMetrics.GAP;
    private static final int FOOTER = 24;

    private static final int KIND_RESUME = 0;
    private static final int KIND_ROW = 1;
    private static final int KIND_OPTIMIZER = 2;
    private static final int KIND_TILE = 3;
    private static final int KIND_DANGER = 4;

    private final List<Item> items = new ArrayList<>();
    // The card is laid out in its design units and then scaled to the window: the
    // reference's card is 61% of the screen's height, so that is what it stays, and on
    // a small GUI space the whole card shrinks instead of running off the screen.
    private int originX;
    private int originY;
    private int panelH;
    private float uiScale = 1f;
    private int selected = -1;
    private int hovered = -1;
    // His rows and tiles are narrow, so the type is stepped down until the longest label
    // in each of them fits inside its box with the same padding. Every row shares the
    // one size, so the card reads as one card rather than a set of different labels.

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
        panelH = PAD * 2 + HEADER + ROW_H * 3 + GAP * 3 + TILE_H * 2 + GAP * 2 + ROW_H + FOOTER;
        uiScale = Math.min(1f, Math.min((this.height * AClientMetrics.HEIGHT_SHARE) / panelH,
                (this.width * 0.42f) / PANEL_W));
        originX = Math.round((this.width - PANEL_W * uiScale) / 2f);
        originY = Math.round((this.height - panelH * uiScale) / 2f);

        int x = PAD;
        int w = PANEL_W - PAD * 2;
        int y = PAD + HEADER;

        items.add(row("RESUME", KIND_RESUME, AClientStyle.ICON_PLAY, x, y, w, this::resume));
        y += ROW_H + GAP;
        items.add(row("ACLIENT SETTINGS", KIND_ROW, AClientStyle.ICON_GEAR, x, y, w,
                () -> open(new AClientSettingsScreen(this))));
        y += ROW_H + GAP;
        items.add(row("ACLIENT OPTIMIZER", KIND_OPTIMIZER, AClientStyle.ICON_BOLT, x, y, w,
                () -> open(new AClientOptimizerScreen(this))));
        y += ROW_H + GAP;

        int tileW = (w - GAP) / 2;
        items.add(tile("Options", AClientStyle.ICON_SLIDERS, x, y, tileW,
                () -> open(new OptionsScreen(this, this.client.options))));
        items.add(tile("Mods", AClientStyle.ICON_MODS, x + tileW + GAP, y, tileW,
                () -> open(new AClientModsScreen(this))));
        y += TILE_H + GAP;
        items.add(tile("Servers", AClientStyle.ICON_GLOBE, x, y, tileW, this::leaveToServers));
        items.add(tile("Advancements", AClientStyle.ICON_TROPHY, x + tileW + GAP, y, tileW,
                this::openAdvancements));

        y += TILE_H + GAP;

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
        Item item = row(label, KIND_TILE, icon, x, y, w, action);
        item.h = TILE_H;
        return item;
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
        // its own wash over it. It runs once per frame - the blur may only happen once a
        // frame, and calling it from render as well crashed with "Can only blur once per
        // frame".
        super.renderBackground(context, mouseX, mouseY, delta);
        context.fill(0, 0, this.width, this.height, 0x55040A12);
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

        AClientStyle.rounded(context, 0, 0, PANEL_W, panelH, 10, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, 0, 0, PANEL_W, panelH, 10);

        int headY = PAD + 4;
        AClientStyle.mark(context, PAD + 2, headY, AClientMetrics.MARK);
        // The type beside the mark starts clear of it: the mark is MARK wide, and the
        // wordmark and subtitle both begin a few units past its right edge.
        int textX = PAD + AClientMetrics.MARK + 7;
        AClientStyle.gradientTextCrisp(context, this.textRenderer, "ACLIENT",
                textX, headY + 3, AClientStyle.ACCENT_BRIGHT, AClientStyle.PURPLE);
        AClientStyle.uiTracked(context, this.textRenderer, "GAME PAUSED",
                textX + 1, headY + 24, 1, AClientStyle.MUTED);
        context.fill(PAD, headY + HEADER - 12, PANEL_W - PAD, headY + HEADER - 11, 0x1AFFFFFF);

        int under = -1;
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            item.hot = item.inside(mx, my);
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
        AClientStyle.uiCentred(context, this.textRenderer, version, 0, PANEL_W,
                panelH - FOOTER + 6, AClientStyle.MUTED);

        matrices.popMatrix();
    }

    private void drawItem(DrawContext context, Item item, boolean focused) {
        int x = item.x;
        int y = item.y;
        int w = item.w;
        int h = item.h;
        boolean hot = item.hot || focused;

        if (item.kind == KIND_TILE) {
            AClientStyle.rounded(context, x, y, w, h, AClientMetrics.ROW_RADIUS, hot ? 0x24FFFFFF : 0x12FFFFFF);
            AClientStyle.roundedBorder(context, x, y, w, h, AClientMetrics.ROW_RADIUS, hot ? AClientStyle.ACCENT : 0x1FFFFFFF);
            // His tiles are two-tone marks: the sliders run purple to blue and the puzzle
            // carries a purple cog. They keep that at rest and go to one bright colour
            // under the pointer, which is the interaction layer's own state.
            // The tiles carry his marks at the size his own are drawn: eighteen units, the
            // label under them rather than beside them.
            if (hot) {
                AClientStyle.icon(context, item.icon, x + (w - 18) / 2, y + 2, 18, AClientStyle.ACCENT_BRIGHT);
            } else {
                AClientStyle.icon(context, item.icon, x + (w - 18) / 2, y + 2, 18);
            }
            // His dim rows are dim, not invisible: bright enough to read against the card,
            // still clearly below the rows that act.
                AClientStyle.uiCentred(context, this.textRenderer, item.label, x, w, y + 22,
                    hot ? AClientStyle.TEXT : AClientStyle.TILE_TEXT);
            return;
        }

        if (item.kind == KIND_RESUME) {
            // The primary action: his accent gradient, white mark and word.
            AClientStyle.gradientBar(context, x, y, w, h, AClientMetrics.ROW_RADIUS,
                    hot ? 0xFF3AD9EC : AClientStyle.ACCENT, hot ? 0xFF9A63E8 : AClientStyle.VIOLET);
            int labelW = AClientStyle.uiWidth(this.textRenderer, item.label);
            int groupX = x + (w - (labelW + 18)) / 2;
            AClientStyle.icon(context, item.icon, groupX, y + (h - 13) / 2, 13, 0xFFFFFFFF);
            AClientStyle.uiText(context, this.textRenderer, item.label, groupX + 18,
                    y + (h - 7) / 2, 0xFFF4FAFF);
            return;
        }

        // His drawing shows the optimizer row with the pointer on it: a solid green bar
        // with white text. That is the hover state, so it is drawn as one - the row fills
        // with his green gradient and the label goes white, and it drops back to the dark
        // row with green text when the pointer leaves.
        if (item.kind == KIND_OPTIMIZER && hot) {
            AClientStyle.gradientBar(context, x, y, w, h, AClientMetrics.ROW_RADIUS,
                    0xFF3CE58B, 0xFF2FAF72);
            AClientStyle.roundedBorder(context, x, y, w, h, AClientMetrics.ROW_RADIUS, 0xFF7CF3B4);
            // His hovered row carries white lettering on the green, not dark lettering.
            AClientStyle.icon(context, item.icon, x + 15, y + (h - 20) / 2, 20, 0xFFF4FAFF);
            AClientStyle.uiText(context, this.textRenderer, item.label, x + 40, y + (h - 7) / 2, 0xFFF4FAFF);
            return;
        }

        int fill;
        int border;
        int text;
        int iconColour;
        switch (item.kind) {
            case KIND_OPTIMIZER -> {
                fill = 0x1A3CE58B;
                border = 0x553CE58B;
                text = AClientStyle.GREEN;
                iconColour = AClientStyle.GREEN;
            }
            case KIND_DANGER -> {
                fill = hot ? 0x33E0576B : 0x14E0576B;
                border = hot ? 0xFFE0576B : 0x44E0576B;
                text = 0xFFF2A5B0;
                iconColour = 0xFFE0576B;
            }
            default -> {
                fill = hot ? 0x24FFFFFF : 0x12FFFFFF;
                border = hot ? AClientStyle.ACCENT : 0x1FFFFFFF;
                text = AClientStyle.TEXT;
                iconColour = hot ? AClientStyle.ACCENT_BRIGHT : 0xFF35E3F0;
            }
        }

        AClientStyle.rounded(context, x, y, w, h, AClientMetrics.ROW_RADIUS, fill);
        AClientStyle.roundedBorder(context, x, y, w, h, AClientMetrics.ROW_RADIUS, border);
        // Rows whose label is coloured by kind keep a one-colour mark; the rest carry
        // his own two-tone glyph, and every row goes white under the pointer.
        if (hot) {
            AClientStyle.icon(context, item.icon, x + 15, y + (h - 20) / 2, 20, 0xFFF4FAFF);
        } else if (item.kind == KIND_DANGER) {
            AClientStyle.icon(context, item.icon, x + 15, y + (h - 20) / 2, 20, iconColour);
        } else {
            AClientStyle.icon(context, item.icon, x + 15, y + (h - 20) / 2, 20);
        }
        AClientStyle.uiText(context, this.textRenderer, item.label, x + 40, y + (h - 7) / 2, text);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            int cx = (int) Math.round((click.x() - originX) / uiScale);
            int cy = (int) Math.round((click.y() - originY) / uiScale);
            for (Item item : items) {
                if (item.inside(cx, cy)) {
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
