package dev.aclient.mod;

import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;

/**
 * The two switches the player can flip, kept in a plain properties file in the game's
 * config folder so they survive a restart. Nothing here changes the game's own
 * settings: these are AClient's own panels and its own readout.
 */
public final class AClientConfig {
    private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("aclient-companion.properties");
    private static boolean pauseMenu = true;
    private static boolean readout = true;
    private static boolean titleScreen = true;
    private static boolean loaded = false;

    private AClientConfig() {
    }

    private static void load() {
        if (loaded) {
            return;
        }
        loaded = true;
        if (!Files.isRegularFile(FILE)) {
            return;
        }
        Properties properties = new Properties();
        try (InputStream in = Files.newInputStream(FILE)) {
            properties.load(in);
        } catch (IOException error) {
            AClientHud.log("could not read the AClient settings: " + error.getMessage());
            return;
        }
        pauseMenu = Boolean.parseBoolean(properties.getProperty("pauseMenu", "true"));
        readout = Boolean.parseBoolean(properties.getProperty("readout", "true"));
        titleScreen = Boolean.parseBoolean(properties.getProperty("titleScreen", "true"));
    }

    private static void save() {
        Properties properties = new Properties();
        properties.setProperty("pauseMenu", Boolean.toString(pauseMenu));
        properties.setProperty("readout", Boolean.toString(readout));
        properties.setProperty("titleScreen", Boolean.toString(titleScreen));
        try (OutputStream out = Files.newOutputStream(FILE)) {
            properties.store(out, "AClient companion");
        } catch (IOException error) {
            AClientHud.log("could not write the AClient settings: " + error.getMessage());
        }
    }

    public static boolean pauseMenu() {
        load();
        return pauseMenu;
    }

    public static void setPauseMenu(boolean value) {
        load();
        pauseMenu = value;
        save();
    }

    public static boolean readout() {
        load();
        return readout;
    }

    public static void setReadout(boolean value) {
        load();
        readout = value;
        save();
    }

    public static boolean titleScreen() {
        load();
        return titleScreen;
    }

    public static void setTitleScreen(boolean value) {
        load();
        titleScreen = value;
        save();
    }
}
