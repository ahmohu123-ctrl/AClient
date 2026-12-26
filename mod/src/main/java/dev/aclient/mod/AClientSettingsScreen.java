package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;

/**
 * AClient's own switches, and the way through to what it has installed - in the pause
 * card's style rather than the game's. Nothing here belongs to Minecraft itself: the
 * game's own settings stay behind the Options row.
 */
public class AClientSettingsScreen extends AClientListScreen {
    public AClientSettingsScreen(Screen parent) {
        super(parent, "AClient Settings");
    }

    @Override
    protected String title() {
        return "ACLIENT SETTINGS";
    }

    @Override
    protected String subtitle() {
        return "what AClient draws inside the game";
    }

    @Override
    protected void refresh() {
        rows.clear();
        rows.add(toggle("INSIDE THE GAME", "AClient title screen", AClientConfig::titleScreen, AClientConfig::setTitleScreen));
        rows.add(toggle("INSIDE THE GAME", "AClient pause menu", AClientConfig::pauseMenu, AClientConfig::setPauseMenu));
        rows.add(toggle("INSIDE THE GAME", "FPS and ping readout", AClientConfig::readout, AClientConfig::setReadout));
        rows.add(new Row("ACLIENT", "HUD overlays", "what shows, how big, where", AClientStyle.ICON_BOLT,
                AClientStyle.SOFT, () -> MinecraftClient.getInstance().setScreen(new AClientHudScreen(this))));
        rows.add(new Row("ACLIENT", "Installed versions", "", AClientStyle.ICON_STACK, AClientStyle.SOFT,
                () -> MinecraftClient.getInstance().setScreen(new AClientVersionsScreen(this))));
    }

    private interface Read {
        boolean get();
    }

    private interface Write {
        void set(boolean value);
    }

    private Row toggle(String section, String label, Read read, Write write) {
        boolean on = read.get();
        return new Row(section, label, on ? "on" : "off", AClientStyle.ICON_GEAR,
                on ? AClientStyle.GREEN : AClientStyle.MUTED, () -> {
                    write.set(!read.get());
                    refresh();
                    note = label + " is " + (read.get() ? "on" : "off") + ".";
                });
    }

    @Override
    protected String footer() {
        return "Saved in the instance's config file.";
    }
}
