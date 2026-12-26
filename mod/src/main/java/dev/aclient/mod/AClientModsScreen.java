package dev.aclient.mod;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;

import java.awt.Desktop;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

/**
 * The jars that are really in this instance's mods folder, in the pause card's style.
 *
 * Each row is one jar. Enter or a click switches it off or back on, which is the
 * launcher's own rule as well: a jar named .jar.disabled is skipped at start. The list
 * is read from the folder every time it changes, so it can never show a mod that is not
 * on the disk, and the row says which state it is in rather than implying one.
 */
public class AClientModsScreen extends AClientListScreen {
    private File folder;
    private int on;
    private int jars;
    /**
     * The switches the game could not perform itself, by jar name: Windows keeps a loaded
     * jar open, so the launcher applies these at the next start. Read from the instance's
     * config, written there when a rename fails.
     */
    private final java.util.Map<String, Boolean> pending = new java.util.LinkedHashMap<>();

    private java.io.File pendingFile() {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.runDirectory == null) {
            return null;
        }
        java.io.File config = new java.io.File(client.runDirectory, "config");
        return new java.io.File(config, "aclient-pending-mods.properties");
    }

    private void readPending() {
        pending.clear();
        java.io.File file = pendingFile();
        if (file == null || !file.isFile()) {
            return;
        }
        java.util.Properties properties = new java.util.Properties();
        try (java.io.InputStream in = java.nio.file.Files.newInputStream(file.toPath())) {
            properties.load(in);
        } catch (java.io.IOException error) {
            AClientHud.log("could not read the pending mod switches: " + error.getMessage());
            return;
        }
        for (String name : properties.stringPropertyNames()) {
            pending.put(name, Boolean.parseBoolean(properties.getProperty(name)));
        }
    }

    /** The disk already says what was asked, so there is nothing left for the launcher. */
    private void clearPending(String name) {
        java.io.File file = pendingFile();
        pending.remove(name);
        if (file == null || !file.isFile()) {
            return;
        }
        java.util.Properties properties = new java.util.Properties();
        try (java.io.InputStream in = java.nio.file.Files.newInputStream(file.toPath())) {
            properties.load(in);
        } catch (java.io.IOException error) {
            return;
        }
        properties.remove(name);
        try {
            if (properties.isEmpty()) {
                java.nio.file.Files.deleteIfExists(file.toPath());
                return;
            }
            try (java.io.OutputStream out = java.nio.file.Files.newOutputStream(file.toPath())) {
                properties.store(out, "Mod switches from the in-game library, applied by AClient at the next launch.");
            }
        } catch (java.io.IOException error) {
            AClientHud.log("could not rewrite the pending mod switches: " + error.getMessage());
        }
    }

    private boolean writePending(String name, boolean on) {
        java.io.File file = pendingFile();
        if (file == null) {
            return false;
        }
        java.util.Properties properties = new java.util.Properties();
        if (file.isFile()) {
            try (java.io.InputStream in = java.nio.file.Files.newInputStream(file.toPath())) {
                properties.load(in);
            } catch (java.io.IOException ignored) {
                // A file that cannot be read is replaced by the one switch we know about.
            }
        }
        properties.setProperty(name, Boolean.toString(on));
        try {
            if (file.getParentFile() != null) {
                file.getParentFile().mkdirs();
            }
            try (java.io.OutputStream out = java.nio.file.Files.newOutputStream(file.toPath())) {
                properties.store(out, "Mod switches from the in-game library, applied by AClient at the next launch.");
            }
            pending.put(name, on);
            return true;
        } catch (java.io.IOException error) {
            AClientHud.log("could not write the pending mod switches: " + error.getMessage());
            return false;
        }
    }

    public AClientModsScreen(Screen parent) {
        super(parent, "Mods");
    }

    @Override
    protected String title() {
        return "MOD LIBRARY";
    }

    @Override
    protected String subtitle() {
        return jars == 0 ? "this instance's mods folder"
                : on + " of " + jars + " switched on";
    }

    @Override
    protected void refresh() {
        rows.clear();
        on = 0;
        jars = 0;
        readPending();
        MinecraftClient client = MinecraftClient.getInstance();
        folder = client == null || client.runDirectory == null ? null : new File(client.runDirectory, "mods");
        File[] jars = folder == null ? null : folder.listFiles((dir, name) ->
                name.endsWith(".jar") || name.endsWith(".jar.disabled"));
        if (jars != null) {
            Arrays.sort(jars, Comparator.comparing(File::getName, String.CASE_INSENSITIVE_ORDER));
        }
        this.jars = jars == null ? 0 : jars.length;
        if (jars != null) {
            for (File jar : jars) {
                boolean onDisk = jar.getName().endsWith(".jar");
                String label = jar.getName().replace(".jar.disabled", "").replace(".jar", "");
                // A switch the game could not perform is still a switch: the row shows the
                // state the jar will have at the next start, and says so.
                Boolean wanted = pending.get(label);
                boolean enabled = wanted == null ? onDisk : wanted;
                if (enabled) {
                    on++;
                }
                String when = wanted == null ? "" : "next launch";
                rows.add(new Row("IN THIS INSTANCE", label, when, AClientStyle.ICON_MODS,
                        AClientStyle.MUTED, enabled, () -> switchJar(jar)));
            }
        }
        if (jars == null || jars.length == 0) {
            rows.add(new Row("IN THIS INSTANCE", "No jars in this instance's mods folder", "", AClientStyle.ICON_MODS,
                    AClientStyle.MUTED, null));
        }
        rows.add(new Row("FOLDER", "Open the mods folder", "", AClientStyle.ICON_GEAR,
                AClientStyle.SOFT, this::openFolder));
    }

    /**
     * The launcher's own switch: the jar keeps its name and gains .disabled, or loses it.
     * The game holds its own jars open, so the rename usually fails while the game runs.
     * The switch is not dropped then: it is written into the instance's config, and the
     * launcher performs it a moment before the game starts, which is the same effect at
     * the same time - the next launch.
     */
    private void switchJar(File jar) {
        String base = jar.getName().replace(".jar.disabled", "").replace(".jar", "");
        Boolean wanted = pending.get(base);
        boolean enabled = wanted == null ? jar.getName().endsWith(".jar") : wanted;
        boolean next = !enabled;
        String name = jar.getName();
        File target = new File(jar.getParentFile(), jar.getName().endsWith(".jar")
                ? name + ".disabled"
                : name.substring(0, name.length() - ".disabled".length()));
        if (jar.renameTo(target)) {
            clearPending(base);
            note = (enabled ? "Switched off " : "Switched on ") + name.replace(".jar", "")
                    + " - the game reads this at its next start.";
        } else if (writePending(base, next)) {
            note = (next ? "Switched off " : "Switched on ") + base
                    + " - the game is holding the jar, so AClient applies it at the next launch.";
        } else {
            note = "Could not switch " + base + ": the file is in use and the request could not be saved.";
            return;
        }
        refresh();
        if (selected >= rows.size()) {
            selected = Math.max(0, rows.size() - 1);
        }
    }

    private void openFolder() {
        if (folder == null || !folder.isDirectory()) {
            note = "This instance has no mods folder yet.";
            return;
        }
        try {
            if (!Desktop.isDesktopSupported()) {
                note = "This machine cannot open a folder from the game.";
                return;
            }
            Desktop.getDesktop().open(folder);
            note = "Opened " + folder.getAbsolutePath();
        } catch (Exception error) {
            note = "Could not open the folder: " + error.getMessage();
        }
    }

    @Override
    protected String footer() {
        return "Enter flips a jar on or off.";
    }
}
