package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;

/**
 * The HUD's own settings, in the launcher's card language, with the overlay itself drawn
 * above the card where it really sits: drag an element to move it, and the card controls
 * what shows and how big it is.
 *
 * Everything here is saved as it changes - visibility, size and place per element - so
 * the overlay comes back exactly as the player left it. Nothing is shown that the HUD
 * does not really draw.
 */
public class AClientHudScreen extends AClientListScreen {
    private static final float[] SCALES = {0.75f, 1f, 1.25f, 1.5f};
    private static final int[] ELEMENTS = {AClientHud.FPS, AClientHud.PING, AClientHud.KEYS};

    private int dragElement = -1;
    private int dragOffX;
    private int dragOffY;
    private int liveX = -1;
    private int liveY = -1;

    public AClientHudScreen(Screen parent) {
        super(parent, "HUD");
    }

    @Override
    protected boolean cardAtBottom() {
        return true;
    }

    @Override
    protected String title() {
        return "HUD OVERLAYS";
    }

    @Override
    protected String subtitle() {
        return "what the overlay shows, how big, and where";
    }

    private static String name(int element) {
        return element == AClientHud.FPS ? "FPS counter" : element == AClientHud.PING ? "Ping" : "Key hints";
    }

    private static int icon(int element) {
        return element == AClientHud.FPS ? AClientStyle.ICON_BOLT
                : element == AClientHud.PING ? AClientStyle.ICON_GLOBE : AClientStyle.ICON_SLIDERS;
    }

    private static String percent(float scale) {
        return Math.round(scale * 100) + "%";
    }

    @Override
    protected void refresh() {
        rows.clear();
        for (int element : ELEMENTS) {
            boolean on = AClientConfig.hudOn(element);
            rows.add(new Row("ELEMENTS", name(element), on ? "on" : "off", icon(element),
                    on ? AClientStyle.GREEN : AClientStyle.MUTED, () -> {
                        AClientConfig.setHudOn(element, !AClientConfig.hudOn(element));
                        note = name(element) + " is now " + (AClientConfig.hudOn(element) ? "on" : "off") + ".";
                        refresh();
                    }));
            rows.add(new Row(name(element) + " size", percent(AClientConfig.hudScale(element)),
                    AClientStyle.ICON_SLIDERS, AClientStyle.SOFT, () -> {
                        float now = AClientConfig.hudScale(element);
                        float next = SCALES[0];
                        for (int i = 0; i < SCALES.length; i++) {
                            if (Math.abs(SCALES[i] - now) < 0.01f) {
                                next = SCALES[(i + 1) % SCALES.length];
                                break;
                            }
                        }
                        AClientConfig.setHudScale(element, next);
                        note = name(element) + " is now " + percent(next) + ".";
                        refresh();
                    }));
        }
        rows.add(new Row("PLACE", "Reset positions", "back to the corners",
                AClientStyle.ICON_GEAR, AClientStyle.SOFT, () -> {
                    AClientConfig.resetHudPositions();
                    note = "Positions reset.";
                }));
        rows.add(new Row("Close the editor", "", AClientStyle.ICON_PLAY, AClientStyle.SOFT, this::close));
    }

    @Override
    protected String footer() {
        return "Drag to move, Tab to step, Esc to close.";
    }

    /** An element's place on this screen, with the drag in progress taken into account. */
    private boolean reported = false;

    private int[] place(int element) {
        int[] size = AClientHud.size(element, this.textRenderer);
        int x = element == dragElement && liveX >= 0 ? liveX : AClientConfig.hudX(element);
        int y = element == dragElement && liveY >= 0 ? liveY : AClientConfig.hudY(element);
        if (AClientConfig.hudRight(element)) {
            x = this.width - size[0] - x;
        }
        return new int[]{x, y};
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        // The overlay first, where it really sits, so dragging moves the thing itself
        // rather than a picture of it.
        boolean report = !reported;
        reported = true;
        for (int element : ELEMENTS) {
            if (!AClientConfig.hudOn(element)) {
                if (report) {
                    AClientHud.log("HUD editor: " + AClientHud.name(element) + " is off");
                }
                continue;
            }
            int[] at = place(element);
            int[] size = AClientHud.size(element, this.textRenderer);
            if (report) {
                AClientHud.log("HUD editor: " + AClientHud.name(element) + " at " + at[0] + "," + at[1]
                        + " size " + size[0] + "x" + size[1] + " on canvas " + this.width + "x" + this.height
                        + " gui scale " + this.client.getWindow().getScaleFactor());
            }
            AClientHud.draw(context, this.textRenderer, element, at[0], at[1], true);
        }
        super.render(context, mouseX, mouseY, delta);
    }

    private int elementAt(double mouseX, double mouseY) {
        for (int element : ELEMENTS) {
            if (!AClientConfig.hudOn(element)) {
                continue;
            }
            int[] size = AClientHud.size(element, this.textRenderer);
            int[] at = place(element);
            if (mouseX >= at[0] && mouseX < at[0] + size[0] && mouseY >= at[1] && mouseY < at[1] + size[1]) {
                return element;
            }
        }
        return -1;
    }

    @Override
    public boolean mouseClicked(Click click, boolean doubled) {
        if (click.button() == 0) {
            int element = elementAt(click.x(), click.y());
            if (element >= 0) {
                int[] at = place(element);
                dragElement = element;
                dragOffX = (int) Math.round(click.x()) - at[0];
                dragOffY = (int) Math.round(click.y()) - at[1];
                liveX = -1;
                liveY = -1;
                return true;
            }
        }
        return super.mouseClicked(click, doubled);
    }

    @Override
    public boolean mouseDragged(Click click, double offsetX, double offsetY) {
        if (dragElement >= 0) {
            int[] size = AClientHud.size(dragElement, this.textRenderer);
            int x = (int) Math.round(click.x()) - dragOffX;
            int y = (int) Math.round(click.y()) - dragOffY;
            x = Math.max(0, Math.min(x, this.width - size[0]));
            y = Math.max(0, Math.min(y, this.height - size[1]));
            liveX = x;
            liveY = y;
            return true;
        }
        return super.mouseDragged(click, offsetX, offsetY);
    }

    @Override
    public boolean mouseReleased(Click click) {
        if (dragElement >= 0) {
            int element = dragElement;
            int x = liveX >= 0 ? liveX : AClientConfig.hudX(element);
            int y = liveY >= 0 ? liveY : AClientConfig.hudY(element);
            boolean right = AClientConfig.hudRight(element);
            int[] size = AClientHud.size(element, this.textRenderer);
            int stored = right ? this.width - size[0] - x : x;
            AClientConfig.setHudPosition(element, Math.max(0, stored), y, right);
            note = name(element) + " moved.";
            dragElement = -1;
            liveX = -1;
            liveY = -1;
            return true;
        }
        return super.mouseReleased(click);
    }
}
