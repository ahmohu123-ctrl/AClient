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

    /**
     * The HUD's three elements, each with its own switch, its own scale and its own
     * place on the screen. Kept as plain keys in the same file so the whole overlay -
     * what shows, how big and where - comes back exactly as the player left it.
     */
    private static final String[] ELEMENTS = {"fps", "ping", "keys"};
    private static final boolean[] elementOn = {true, true, true};
    private static final float[] elementScale = {1f, 1f, 1f};
    private static final int[] elementX = {6, 74, 6};
    private static final int[] elementY = {6, 6, 40};
    private static final boolean[] elementRight = {false, false, true};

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
        for (int i = 0; i < ELEMENTS.length; i++) {
            String id = ELEMENTS[i];
            elementOn[i] = Boolean.parseBoolean(properties.getProperty("hud." + id, Boolean.toString(elementOn[i])));
            elementRight[i] = Boolean.parseBoolean(properties.getProperty("hud." + id + ".right", Boolean.toString(elementRight[i])));
            try {
                elementScale[i] = Float.parseFloat(properties.getProperty("hud." + id + ".scale", Float.toString(elementScale[i])));
                elementX[i] = Integer.parseInt(properties.getProperty("hud." + id + ".x", Integer.toString(elementX[i])));
                elementY[i] = Integer.parseInt(properties.getProperty("hud." + id + ".y", Integer.toString(elementY[i])));
            } catch (NumberFormatException error) {
                AClientHud.log("a HUD setting in the file is not a number, keeping the default");
            }
        }
    }

    private static void save() {
        Properties properties = new Properties();
        properties.setProperty("pauseMenu", Boolean.toString(pauseMenu));
        properties.setProperty("readout", Boolean.toString(readout));
        properties.setProperty("titleScreen", Boolean.toString(titleScreen));
        for (int i = 0; i < ELEMENTS.length; i++) {
            String id = ELEMENTS[i];
            properties.setProperty("hud." + id, Boolean.toString(elementOn[i]));
            properties.setProperty("hud." + id + ".right", Boolean.toString(elementRight[i]));
            properties.setProperty("hud." + id + ".scale", Float.toString(elementScale[i]));
            properties.setProperty("hud." + id + ".x", Integer.toString(elementX[i]));
            properties.setProperty("hud." + id + ".y", Integer.toString(elementY[i]));
        }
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

    /** The index of a HUD element by name: "fps", "ping" or "keys". */
    public static int element(String id) {
        for (int i = 0; i < ELEMENTS.length; i++) {
            if (ELEMENTS[i].equals(id)) {
                return i;
            }
        }
        return -1;
    }

    public static boolean hudOn(int element) {
        load();
        return elementOn[element];
    }

    public static void setHudOn(int element, boolean value) {
        load();
        elementOn[element] = value;
        save();
    }

    public static float hudScale(int element) {
        load();
        return elementScale[element];
    }

    public static void setHudScale(int element, float value) {
        load();
        elementScale[element] = value;
        save();
    }

    public static int hudX(int element) {
        load();
        return elementX[element];
    }

    public static int hudY(int element) {
        load();
        return elementY[element];
    }

    public static boolean hudRight(int element) {
        load();
        return elementRight[element];
    }

    public static void setHudPosition(int element, int x, int y, boolean right) {
        load();
        elementX[element] = x;
        elementY[element] = y;
        elementRight[element] = right;
        save();
    }

    public static void resetHudPositions() {
        load();
        int[] x = {6, 74, 6};
        int[] y = {6, 6, 40};
        boolean[] right = {false, false, true};
        for (int i = 0; i < ELEMENTS.length; i++) {
            elementX[i] = x[i];
            elementY[i] = y[i];
            elementRight[i] = right[i];
        }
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
