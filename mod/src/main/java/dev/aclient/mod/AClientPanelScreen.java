package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.Click;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;

/**
 * The shared shape of AClient's own in-game screens: the card, the header, a Back row
 * at the bottom, and a list of rows that each do one thing.
 */
public abstract class AClientPanelScreen extends Screen {
    protected static final int PANEL_W = 268;
    protected static final int ROW_H = 24;
    protected static final int GAP = 5;
    protected static final int HEADER = 44;

    protected final Screen parent;
    protected int panelX;
    protected int panelY;
    protected int panelH;

    protected AClientPanelScreen(Screen parent, String title) {
        super(Text.literal(title));
        this.parent = parent;
    }

    protected abstract String subtitle();

    /** The rows, top to bottom: a label and what it does. */
    protected abstract java.util.List<String> labels();

    protected abstract void activate(int index);

    protected abstract String footer();

    protected int rows() {
        return labels().size();
    }

    @Override
    protected void init() {
        panelX = (this.width - PANEL_W) / 2;
        panelH = HEADER + GAP + rows() * (ROW_H + GAP) + 22 + 24;
        panelY = Math.max(10, (this.height - panelH) / 2);
    }

    protected int rowY(int index) {
        return panelY + HEADER + GAP + index * (ROW_H + GAP);
    }

    protected boolean rowHot(int index, double mouseX, double mouseY) {
        int x = panelX + 14;
        int y = rowY(index);
        int w = PANEL_W - 28;
        return mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + ROW_H;
    }

    protected void click() {
        MinecraftClient.getInstance().getSoundManager()
                .play(PositionedSoundInstance.ui(SoundEvents.UI_BUTTON_CLICK, 1.0F));
    }

    @Override
    public void close() {
        MinecraftClient.getInstance().setScreen(this.parent);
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
        AClientStyle.rounded(context, panelX, panelY, PANEL_W, panelH, 10, AClientStyle.GLASS);
        AClientStyle.gradientBorder(context, panelX, panelY, PANEL_W, panelH, 10);

        AClientStyle.mark(context, panelX + 16, panelY + 12, 14);
        context.drawText(this.textRenderer, this.title.getString(), panelX + 36, panelY + 10, AClientStyle.TEXT, false);
        context.drawText(this.textRenderer, subtitle(), panelX + 36, panelY + 21, AClientStyle.MUTED, false);
        context.fill(panelX + 14, panelY + HEADER - 6, panelX + PANEL_W - 14, panelY + HEADER - 5, 0x33FFFFFF);

        java.util.List<String> labels = labels();
        for (int i = 0; i < labels.size(); i++) {
            int x = panelX + 14;
            int y = rowY(i);
            int w = PANEL_W - 28;
            boolean hot = rowHot(i, mouseX, mouseY);
            AClientStyle.rounded(context, x, y, w, ROW_H, 8, hot ? AClientStyle.ROW_HOT : AClientStyle.ROW);
            AClientStyle.border(context, x, y, w, ROW_H, 8, hot ? AClientStyle.CYAN : AClientStyle.EDGE);
            context.drawText(this.textRenderer, labels.get(i), x + 12, y + (ROW_H - 8) / 2,
                    hot ? AClientStyle.TEXT : 0xFFC9D8EC, false);
        }

        String footer = footer();
        if (!footer.isEmpty()) {
            context.drawText(this.textRenderer, footer, panelX + 16, panelY + panelH - 34, AClientStyle.MUTED, false);
        }
        AClientStyle.centred(context, this.textRenderer, "Esc - back", panelX, PANEL_W, panelY + panelH - 14, AClientStyle.MUTED);
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            for (int i = 0; i < rows(); i++) {
                if (rowHot(i, click.x(), click.y())) {
                    click();
                    activate(i);
                    return true;
                }
            }
        }
        return super.mouseClicked(click, doubled);
    }

    @Override
    public boolean keyPressed(KeyInput input) {
        if (input.key() == 256) {
            close();
            return true;
        }
        return super.keyPressed(input);
    }
}
