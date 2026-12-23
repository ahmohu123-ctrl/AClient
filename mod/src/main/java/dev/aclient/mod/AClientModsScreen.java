package dev.aclient.mod;

import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.gui.screen.Screen;

import java.util.ArrayList;
import java.util.List;

/** The mods that are really loaded in this game, by name and version. */
public class AClientModsScreen extends AClientPanelScreen {
    private final List<String> rows = new ArrayList<>();

    public AClientModsScreen(Screen parent) {
        super(parent, "Mods");
        for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
            String name = mod.getMetadata().getName();
            String version = mod.getMetadata().getVersion().getFriendlyString();
            rows.add(name + "  " + version);
        }
    }

    @Override
    protected String subtitle() {
        return rows.size() + " loaded";
    }

    @Override
    protected List<String> labels() {
        return rows;
    }

    @Override
    protected void activate(int index) {
        // The list is a list: there is nothing to do to a mod from here.
    }

    @Override
    protected String footer() {
        return "";
    }
}
