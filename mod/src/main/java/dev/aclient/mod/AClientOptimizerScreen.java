package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;

import java.util.List;

/**
 * The optimizer panel. The numbers are the game's own: the frame rate it reports right
 * now and the view distance it is set to. The presets change that same setting, so the
 * panel never claims a boost it did not make.
 */
public class AClientOptimizerScreen extends AClientPanelScreen {
    private static final int[] DISTANCES = {8, 6, 4};

    public AClientOptimizerScreen(Screen parent) {
        super(parent, "AClient Optimizer");
    }

    private int distance() {
        return MinecraftClient.getInstance().options.getViewDistance().getValue();
    }

    @Override
    protected String subtitle() {
        return "FPS now: " + AClientHud.fps() + "   -   view distance: " + distance();
    }

    @Override
    protected List<String> labels() {
        return List.of(
                "Balanced - view distance " + DISTANCES[0],
                "Max FPS - view distance " + DISTANCES[1],
                "Ultra Potato - view distance " + DISTANCES[2]);
    }

    @Override
    protected void activate(int index) {
        if (index >= 0 && index < DISTANCES.length) {
            MinecraftClient.getInstance().options.getViewDistance().setValue(DISTANCES[index]);
        }
    }

    @Override
    protected String footer() {
        return "Sets the game's own view distance; FPS is what the game reports";
    }
}
