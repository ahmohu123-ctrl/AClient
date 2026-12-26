package dev.aclient.mod;

import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.gui.screen.multiplayer.MultiplayerScreen;
import net.minecraft.client.gui.screen.option.OptionsScreen;
import net.minecraft.client.gui.screen.world.SelectWorldScreen;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * AClient's title screen, drawn in place of the game's own.
 *
 * The layout is the one in his concept: the mark and the wordmark at the top with the
 * version under them, the player card under the header, his seven rows in one column,
 * and the two lines at the foot of the screen - what this is built on at the left and
 * what it is doing at the right.
 *
 * Every row does what it says. Singleplayer opens the world list, Multiplayer the
 * server list, Mod Library AClient's own list of the mods really loaded, AClient
 * Settings its own switches, Options the game's settings, and Quit closes the game.
 * The server row opens the game's server list too: AClient has no server directory of
 * its own yet, and a row that opened a screen with nothing behind it would be worse
 * than one that opens the list the player already has.
 */
public class AClientTitleScreen extends TitleScreen {
    private static final int PANEL_W = 262;
    private static final int PAD = AClientMetrics.INSET;
    private static final int HEADER = 74;
    private static final int PLAYER_H = 34;
    private static final int ROW_H = AClientMetrics.ROW_H;
    private static final int GAP = AClientMetrics.GAP;

    private static final int KIND_PRIMARY = 0;
    private static final int KIND_ROW = 1;
    private static final int KIND_DANGER = 2;

    private final List<Item> items = new ArrayList<>();
    private int originX;
    private int originY;
    private int panelH;
    private float uiScale = 1f;
    private int selected;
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

    public AClientTitleScreen() {
        super();
    }

    @Override
    protected void init() {
        // The game's own buttons are not built at all: this screen is the client's, and
        // an invisible vanilla button under ours would still answer the mouse.
        items.clear();
        panelH = PAD * 2 + HEADER + PLAYER_H + GAP + ROW_H * 7 + GAP * 6;
        // 0.80 rather than 0.86: the two foot lines are drawn under the card, and at 0.86
        // the card pushed them past the window's bottom edge, where the taskbar covered
        // them and the frame showed a line cut in half.
        uiScale = Math.min(1f, Math.min((this.height * 0.80f) / panelH, (this.width * 0.58f) / PANEL_W));
        originX = Math.round((this.width - PANEL_W * uiScale) / 2f);
        originY = Math.round((this.height - panelH * uiScale) / 2f);

        int x = PAD;
        int w = PANEL_W - PAD * 2;
        int y = PAD + HEADER + PLAYER_H + GAP;

        items.add(row("SINGLEPLAYER", KIND_PRIMARY, AClientStyle.ICON_PLAY, x, y, w,
                () -> open(new SelectWorldScreen(this))));
        y += ROW_H + GAP;
        items.add(row("MULTIPLAYER", KIND_ROW, AClientStyle.ICON_GLOBE, x, y, w,
                () -> open(new MultiplayerScreen(this))));
        y += ROW_H + GAP;
        items.add(row("APEX SERVERS & REALMS", KIND_ROW, AClientStyle.ICON_GLOBE, x, y, w,
                () -> open(new MultiplayerScreen(this))));
        y += ROW_H + GAP;
        items.add(row("MOD LIBRARY & MANAGER", KIND_ROW, AClientStyle.ICON_MODS, x, y, w,
                () -> open(new AClientModsScreen(this))));
        y += ROW_H + GAP;
        items.add(row("APEX CLIENT SETTINGS", KIND_ROW, AClientStyle.ICON_GEAR, x, y, w,
                () -> open(new AClientSettingsScreen(this))));
        y += ROW_H + GAP;
        items.add(row("OPTIONS", KIND_ROW, AClientStyle.ICON_SLIDERS, x, y, w,
                () -> open(new OptionsScreen(this, this.client.options))));
        y += ROW_H + GAP;
        items.add(row("QUIT GAME", KIND_DANGER, AClientStyle.ICON_POWER, x, y, w, this::quit));

        selected = 0;
        AClientHud.log("AClient title screen opened with " + items.size() + " rows");
    }

    private Item row(String label, int kind, int icon, int x, int y, int w, Runnable action) {
        Item item = new Item(label, kind, icon, action);
        item.x = x;
        item.y = y;
        item.w = w;
        item.h = ROW_H;
        return item;
    }

    private void open(Screen screen) {
        click();
        this.client.setScreen(screen);
    }

    private void quit() {
        click();
        MinecraftClient.getInstance().scheduleStop();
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
        // Escape on the title screen has nothing to close to.
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        // AClient's own background rather than the game's panorama: the panorama is
        // started by the vanilla screen's own init, which this screen does not run, and
        // the frame came out black. This is the launcher's stage instead - the deep
        // navy wash, a glow behind the card and a horizon under it - so the screen has a
        // background that is drawn here and cannot go missing.
        int top = 0xFF070C14;
        int bottom = 0xFF0D1A26;
        for (int y = 0; y < this.height; y++) {
            float t = this.height <= 1 ? 0f : y / (float) (this.height - 1);
            context.fill(0, y, this.width, y + 1, AClientStyle.blend(top, bottom, t));
        }
        int glowW = Math.round(PANEL_W * uiScale * 1.9f);
        int glowX = Math.round((this.width - glowW) / 2f);
        int glowY = Math.round(this.height * 0.42f);
        context.fillGradient(glowX, glowY - 90, glowX + glowW, glowY + 90, 0x1829C9DF, 0x0029C9DF);
        context.fill(0, glowY + 40, this.width, glowY + 41, 0x1A35E3F0);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        // The game calls renderBackground before render, so the stage is already down;
        // calling it again here would draw the wash twice. Only the card is drawn from
        // this point.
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
        drawPlayerCard(context);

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

        matrices.popMatrix();

        drawFoot(context);
    }

    private void drawHeader(DrawContext context) {
        int headY = PAD + 6;
        int markSize = AClientMetrics.MARK;
        // The mark and the wordmark are centred as one group, the way his header sits.
        int wordW = AClientStyle.uiBigWidth(this.textRenderer, "AClient");
        int groupW = markSize + 9 + wordW;
        int groupX = (PANEL_W - groupW) / 2;
        AClientStyle.mark(context, groupX, headY, markSize);
        AClientStyle.gradientTextCrisp(context, this.textRenderer, "AClient",
                groupX + markSize + 9, headY + 12, AClientStyle.ACCENT_BRIGHT, AClientStyle.PURPLE);

        String version = "v" + AClientCompanion.VERSION;
        AClientStyle.uiCentred(context, this.textRenderer, version, 0, PANEL_W, headY + 34, AClientStyle.ACCENT);
        String menu = "MAIN MENU";
        int menuW = AClientStyle.uiWidth(this.textRenderer, menu) + menu.length() - 1;
        AClientStyle.uiTracked(context, this.textRenderer, menu, (PANEL_W - menuW) / 2, headY + 50, 1,
                AClientStyle.MUTED);
        context.fill(PAD, headY + HEADER - 14, PANEL_W - PAD, headY + HEADER - 13, 0x1AFFFFFF);
    }

    private void drawPlayerCard(DrawContext context) {
        int x = PAD;
        int y = PAD + HEADER;
        int w = PANEL_W - PAD * 2;
        AClientStyle.rounded(context, x, y, w, PLAYER_H - 4, AClientMetrics.ROW_RADIUS, 0x14FFFFFF);
        AClientStyle.roundedBorder(context, x, y, w, PLAYER_H - 4, AClientMetrics.ROW_RADIUS, 0x1FFFFFFF);

        // The player's own name, read from the session this game is running under. There
        // is no skin texture to draw here without a signed-in account, so the card carries
        // the name and the count instead of a head that would be a grey square.
        String name = "Player";
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.getSession() != null && client.getSession().getUsername() != null) {
            name = client.getSession().getUsername();
        }
        int avatar = PLAYER_H - 12;
        AClientStyle.gradientBar(context, x + 6, y + 4, avatar, avatar, 5,
                AClientStyle.ACCENT, AClientStyle.VIOLET);
        AClientStyle.uiCentred(context, this.textRenderer, name.substring(0, 1).toUpperCase(),
                x + 6, avatar, y + 4 + (avatar - 7) / 2, 0xFF04121A);

        AClientStyle.uiText(context, this.textRenderer, name, x + avatar + 14, y + 6, AClientStyle.TEXT);
        AClientStyle.uiText(context, this.textRenderer, activeMods() + " mods active",
                x + avatar + 14, y + 17, AClientStyle.MUTED);
    }

    /**
     * The mods a player would count: the game's own containers and the loader are not
     * mods, and Fabric API ships as one mod made of many modules, so its modules are
     * counted once under the API itself. A companion-only install reads "1 mod active",
     * not the forty-nine the raw container list holds.
     */
    private static int activeMods() {
        int count = 0;
        for (var mod : FabricLoader.getInstance().getAllMods()) {
            String id = mod.getMetadata().getId();
            // The game's own containers and the loader are not mods, and Fabric API ships
            // as one mod made of many modules: counting any of those would tell a player
            // with one mod that they have forty-nine.
            if (id.equals("minecraft") || id.equals("java") || id.equals("fabricloader")
                    || id.startsWith("fabric-")) {
                continue;
            }
            count++;
        }
        return count;
    }

    private void drawFoot(DrawContext context) {
        MinecraftClient client = MinecraftClient.getInstance();
        String game = client.getGameVersion() == null ? "" : "Minecraft " + client.getGameVersion();
        String left = (game.isEmpty() ? "" : game + "  \u00b7  ") + "AClient v" + AClientCompanion.VERSION;
        // The foot lines sit on the card's own edges rather than the screen's: a window
        // that opens flush with the screen edge cut the first word off this line.
        int footY = originY + Math.round(panelH * uiScale) + 7;
        AClientStyle.uiText(context, this.textRenderer, left, originX, footY, AClientStyle.MUTED);

        long max = Runtime.getRuntime().maxMemory() / (1024L * 1024L);
        long used = (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) / (1024L * 1024L);
        String right = AClientHud.fps() + " fps  \u00b7  " + used + " / " + max + " MB";
        int rightW = AClientStyle.uiWidth(this.textRenderer, right);
        AClientStyle.uiText(context, this.textRenderer, right,
                originX + Math.round(PANEL_W * uiScale) - rightW, footY, AClientStyle.MUTED);
    }

    private void drawItem(DrawContext context, Item item, boolean focused) {
        int x = item.x;
        int y = item.y;
        int w = item.w;
        int h = item.h;
        boolean hot = item.hot || focused;

        if (item.kind == KIND_PRIMARY) {
            AClientStyle.gradientBar(context, x, y, w, h, AClientMetrics.ROW_RADIUS,
                    hot ? 0xFF3AD9EC : AClientStyle.ACCENT, hot ? 0xFF9A63E8 : AClientStyle.VIOLET);
            int labelW = AClientStyle.uiWidth(this.textRenderer, item.label);
            int groupX = x + (w - (labelW + 18)) / 2;
            AClientStyle.icon(context, item.icon, groupX, y + (h - 13) / 2, 13, 0xFFFFFFFF);
            AClientStyle.uiText(context, this.textRenderer, item.label, groupX + 18,
                    y + (h - 7) / 2, 0xFFF4FAFF);
            return;
        }

        int fill;
        int border;
        int text;
        int iconColour;
        if (item.kind == KIND_DANGER) {
            fill = hot ? 0x33E0576B : 0x14E0576B;
            border = hot ? 0xFFE0576B : 0x44E0576B;
            text = 0xFFF2A5B0;
            iconColour = 0xFFE0576B;
        } else {
            fill = hot ? 0x24FFFFFF : 0x12FFFFFF;
            border = hot ? AClientStyle.ACCENT : 0x1FFFFFFF;
            text = AClientStyle.TEXT;
            iconColour = hot ? AClientStyle.ACCENT_BRIGHT : 0xFF35E3F0;
        }

        AClientStyle.rounded(context, x, y, w, h, AClientMetrics.ROW_RADIUS, fill);
        AClientStyle.roundedBorder(context, x, y, w, h, AClientMetrics.ROW_RADIUS, border);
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
