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
    /** Jars whose switch was flipped while the game is running, by name. */
    private final java.util.Set<String> changed = new java.util.HashSet<>();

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
                boolean enabled = jar.getName().endsWith(".jar");
                if (enabled) {
                    on++;
                }
                String label = jar.getName().replace(".jar.disabled", "").replace(".jar", "");
                // A jar switched while the game runs is not off in this game: it is off at
                // the next start. The row says that plainly rather than implying otherwise.
                String when = changed.contains(label) ? "next launch" : "";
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

    /** The launcher's own switch: the jar keeps its name and gains .disabled, or loses it. */
    private void switchJar(File jar) {
        boolean enabled = jar.getName().endsWith(".jar");
        String name = jar.getName();
        File target = new File(jar.getParentFile(), enabled ? name + ".disabled"
                : name.substring(0, name.length() - ".disabled".length()));
        if (!jar.renameTo(target)) {
            note = "Could not rename " + name + ": the file is in use.";
            return;
        }
        changed.add(name.replace(".jar.disabled", "").replace(".jar", ""));
        note = (enabled ? "Switched off " : "Switched on ") + name.replace(".jar", "")
                + " - the game reads this at its next start.";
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
