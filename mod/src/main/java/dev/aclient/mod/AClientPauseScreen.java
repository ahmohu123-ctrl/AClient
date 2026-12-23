package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.gui.screen.advancement.AdvancementsScreen;
import net.minecraft.client.gui.screen.multiplayer.MultiplayerScreen;
import net.minecraft.client.gui.screen.option.OptionsScreen;
import net.minecraft.client.gui.Click;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * AClient's own pause menu, drawn from his mockup: the card on the left with the mark,
 * the gradient Resume bar, AClient Settings, the Optimizer, a grid of the game's own
 * screens, and Disconnect.
 *
 * Every row does the thing it says. The grid opens the game's own Options, the mods
 * that are really loaded, the server list, and the advancement list; Disconnect leaves
 * the world; the version line is the version of the jar that is running.
 */
public class AClientPauseScreen extends Screen {
    private static final int PANEL_W = 208;
    private static final int ROW_MAX = 26;
    private static final int ROW_MIN = 15;
    private static final int GAP_MAX = 6;
    private static final int GAP_MIN = 3;
    private static final int HEADER = 58;

    private static final int KIND_RESUME = 0;
    private static final int KIND_ROW = 1;
    private static final int KIND_OPTIMIZER = 2;
    private static final int KIND_TILE = 3;
    private static final int KIND_DANGER = 4;

    private final List<Item> items = new ArrayList<>();
    private int panelX;
    private int panelY;
    private int panelH;
    // The card is measured against the window, not against a fixed size: a small game
    // window would otherwise cut the last rows off, which is what happened on the
    // runner's 854x480 client area.
    private int rowH = ROW_MAX;
    private int gap = GAP_MAX;
    private int selected = -1;
    private int hovered = -1;

    private static final class Item {
        final String label;
        final int kind;
        final Runnable action;
        int x;
        int y;
        int w;
        int h;
        boolean hot;

        Item(String label, int kind, Runnable action) {
            this.label = label;
            this.kind = kind;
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
        panelX = Math.max(14, this.width / 4 - PANEL_W / 2 + 8);
        int avail = this.height - 12;
        rowH = ROW_MAX;
        gap = GAP_MAX;
        while (heightFor(rowH, gap) > avail && (rowH > ROW_MIN || gap > GAP_MIN)) {
            if (gap > GAP_MIN) {
                gap -= 1;
            } else {
                rowH -= 1;
            }
        }
        panelH = heightFor(rowH, gap);
        panelY = Math.max(6, (this.height - panelH) / 2);

        int x = panelX + 14;
        int w = PANEL_W - 28;
        int y = panelY + HEADER + gap;

        items.add(row("Resume", KIND_RESUME, x, y, w, this::resume));
        y += rowH + gap;
        items.add(row("AClient Settings", KIND_ROW, x, y, w, () -> open(new AClientSettingsScreen(this))));
        y += rowH + gap;
        items.add(row("AClient Optimizer", KIND_OPTIMIZER, x, y, w, () -> open(new AClientOptimizerScreen(this))));
        y += rowH + gap;

        int tileW = (w - gap) / 2;
        items.add(tile("Options", x, y, tileW, () -> open(new OptionsScreen(this, this.client.options))));
        items.add(tile("Mods", x + tileW + gap, y, tileW, () -> open(new AClientModsScreen(this))));
        y += rowH + gap;
        items.add(tile("Servers", x, y, tileW, this::leaveToServers));
        items.add(tile("Advancements", x + tileW + gap, y, tileW, this::openAdvancements));
        y += rowH + gap;

        items.add(row("Disconnect", KIND_DANGER, x, y, w, this::disconnect));

        selected = 0;
        AClientHud.log("AClient pause menu opened with " + items.size() + " rows");
    }

    private static int heightFor(int row, int gap) {
        return HEADER + gap + row * 3 + gap * 2 + (row * 2 + gap) + gap + row + 26;
    }

    private Item row(String label, int kind, int x, int y, int w, Runnable action) {
        Item item = new Item(label, kind, action);
        item.x = x;
        item.y = y;
        item.w = w;
        item.h = rowH;
        return item;
    }

    private Item tile(String label, int x, int y, int w, Runnable action) {
        Item item = new Item(label, KIND_TILE, action);
        item.x = x;
        item.y = y;
        item.w = w;
        item.h = rowH;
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
        // The world stays visible behind the panel, the way his mockup has it.
        context.fill(0, 0, this.width, this.height, 0x66050B14);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        this.renderBackground(context, mouseX, mouseY, delta);
        AClientHud.readout(context, this.textRenderer);

        AClientStyle.rounded(context, panelX, panelY, PANEL_W, panelH, 10, AClientStyle.CARD);
        AClientStyle.edge(context, panelX, panelY, PANEL_W, panelH, 10);

        int logoX = panelX + 18;
        int logoY = panelY + 16;
        AClientStyle.mark(context, logoX, logoY, 26);
        context.drawText(this.textRenderer, "ACLIENT", logoX + 36, logoY + 3, AClientStyle.TEXT, false);
        context.drawText(this.textRenderer, "GAME PAUSED", logoX + 36, logoY + 16, AClientStyle.MUTED, false);
        context.fill(panelX + 14, panelY + 50, panelX + PANEL_W - 14, panelY + 51, 0x33FFFFFF);

        int under = -1;
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            item.hot = item.inside(mouseX, mouseY);
            if (item.hot) {
                under = i;
            }
            drawItem(context, item);
        }
        if (under >= 0 && under != hovered) {
            MinecraftClient.getInstance().getSoundManager()
                    .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 0.35F));
        }
        hovered = under;

        String version = "v" + AClientCompanion.VERSION;
        AClientStyle.centred(context, this.textRenderer, version, panelX, PANEL_W, panelY + panelH - 16, AClientStyle.MUTED);
    }

    private void drawItem(DrawContext context, Item item) {
        int x = item.x;
        int y = item.y;
        int w = item.w;
        int h = item.h;
        int right = x + w;
        int bottom = y + h;
        boolean hot = item.hot || items.indexOf(item) == selected;

        switch (item.kind) {
            case KIND_RESUME -> {
                AClientStyle.gradientBar(context, x, y, w, h, 8,
                        hot ? 0xFF6BF3FF : AClientStyle.CYAN, hot ? 0xFFA98CFF : AClientStyle.PURPLE);
                int textX = x + (w - this.textRenderer.getWidth(item.label)) / 2 + 7;
                AClientStyle.play(context, textX - 16, y + h / 2 - 5, 0xFFFFFFFF);
                context.drawText(this.textRenderer, item.label, textX, y + (h - 8) / 2, 0xFFFFFFFF, false);
            }
            case KIND_OPTIMIZER -> {
                AClientStyle.rounded(context, x, y, w, h, 8, hot ? 0xFF14361F : 0xFF112A19);
                AClientStyle.border(context, x, y, w, h, 8, hot ? AClientStyle.GREEN : 0xFF2E9E63);
                AClientStyle.bolt(context, x + 11, y + 7, AClientStyle.GREEN);
                context.drawText(this.textRenderer, item.label, x + 30, y + (h - 8) / 2, AClientStyle.TEXT, false);
            }
            case KIND_DANGER -> {
                AClientStyle.rounded(context, x, y, w, h, 8, hot ? 0xFF3A1B22 : 0xFF2A1418);
                AClientStyle.border(context, x, y, w, h, 8, hot ? AClientStyle.RED : 0xFF6E2A34);
                context.drawText(this.textRenderer, item.label, x + 14, y + (h - 8) / 2,
                        hot ? 0xFFFFC7CE : 0xFFE8A0A9, false);
            }
            case KIND_TILE -> {
                AClientStyle.rounded(context, x, y, w, h, 8, hot ? AClientStyle.ROW_HOT : AClientStyle.ROW);
                AClientStyle.border(context, x, y, w, h, 8, hot ? AClientStyle.CYAN : AClientStyle.EDGE);
                AClientStyle.centred(context, this.textRenderer, item.label, x, w, y + (h - 8) / 2,
                        hot ? AClientStyle.TEXT : 0xFFC9D8EC);
            }
            default -> {
                AClientStyle.rounded(context, x, y, w, h, 8, hot ? AClientStyle.ROW_HOT : AClientStyle.ROW);
                AClientStyle.border(context, x, y, w, h, 8, hot ? AClientStyle.CYAN : AClientStyle.EDGE);
                AClientStyle.gear(context, x + 11, y + 7, hot ? AClientStyle.CYAN : 0xFF7FB4D8);
                context.drawText(this.textRenderer, item.label, x + 30, y + (h - 8) / 2, AClientStyle.TEXT, false);
            }
        }
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            for (Item item : items) {
                if (item.inside(click.x(), click.y())) {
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
            return true;
        }
        if ((keyCode == 257 || keyCode == 335) && selected >= 0 && selected < items.size()) {
            items.get(selected).action.run();
            return true;
        }
        return super.keyPressed(input);
    }
}
