package dev.aclient.mod;

import net.minecraft.client.gui.screen.Screen;

import java.util.List;

/** AClient's own two switches, and nothing that belongs to the game. */
public class AClientSettingsScreen extends AClientPanelScreen {
    public AClientSettingsScreen(Screen parent) {
        super(parent, "AClient Settings");
    }

    @Override
    protected String subtitle() {
        return "What AClient draws inside the game";
    }

    @Override
    protected List<String> labels() {
        return List.of(
                "AClient title screen: " + (AClientConfig.titleScreen() ? "on" : "off"),
                "AClient pause menu: " + (AClientConfig.pauseMenu() ? "on" : "off"),
                "FPS and ping readout: " + (AClientConfig.readout() ? "on" : "off"));
    }

    @Override
    protected void activate(int index) {
        if (index == 0) {
            AClientConfig.setTitleScreen(!AClientConfig.titleScreen());
        } else if (index == 1) {
            AClientConfig.setPauseMenu(!AClientConfig.pauseMenu());
        } else if (index == 2) {
            AClientConfig.setReadout(!AClientConfig.readout());
        }
    }

    @Override
    protected String footer() {
        return "Saved in config/aclient-companion.properties";
    }
}
