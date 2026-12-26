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
 * The versions AClient has really installed on this machine, in the pause card's style.
 *
 * The list is the launcher's own instances folder, read from the disk: one row per
 * installed version, its folder name, how many jars are in that instance, and which one
 * this game is running in. Enter opens the version's folder.
 *
 * It does not install a version and does not switch to one. A running game cannot
 * restart itself into another version, and the downloader lives in the launcher, so the
 * foot line says that plainly instead of offering a button that would only pretend.
 */
public class AClientVersionsScreen extends AClientListScreen {
    private File instances;
    private File running;
    private int installed;

    public AClientVersionsScreen(Screen parent) {
        super(parent, "Versions");
    }

    @Override
    protected String title() {
        return "VERSIONS";
    }

    @Override
    protected String subtitle() {
        return installed == 0 ? "nothing installed yet"
                : installed + " installed, read from AClient's folder";
    }

    /** Where the launcher keeps its versions: %APPDATA%\AClient\instances on Windows. */
    private static File instancesFolder() {
        String appData = System.getenv("APPDATA");
        if (appData == null || appData.isEmpty()) {
            String home = System.getProperty("user.home", "");
            appData = home + File.separator + "AppData" + File.separator + "Roaming";
        }
        return new File(new File(appData, "AClient"), "instances");
    }

    @Override
    protected void refresh() {
        rows.clear();
        installed = 0;
        instances = instancesFolder();
        MinecraftClient client = MinecraftClient.getInstance();
        running = client == null ? null : client.runDirectory;
        File[] found = instances.listFiles(File::isDirectory);
        if (found != null) {
            Arrays.sort(found, Comparator.comparingLong(File::lastModified).reversed());
        }
        installed = found == null ? 0 : found.length;
        if (found != null) {
            for (File version : found) {
                boolean here = running != null && running.getAbsoluteFile().equals(version.getAbsoluteFile());
                int jars = countJars(new File(version, "mods"));
                String note = here ? "playing now" : jars + (jars == 1 ? " mod" : " mods");
                rows.add(new Row("INSTALLED", version.getName(), note, AClientStyle.ICON_STACK,
                        here ? AClientStyle.GREEN : AClientStyle.MUTED, () -> openFolder(version)));
            }
        }
        if (found == null || found.length == 0) {
            rows.add(new Row("INSTALLED", "No versions in " + instances.getPath(), "", AClientStyle.ICON_STACK,
                    AClientStyle.MUTED, null));
        }
        rows.add(new Row("FOLDER", "Open the versions folder", "", AClientStyle.ICON_GEAR,
                AClientStyle.SOFT, this::openInstances));
    }

    private static int countJars(File mods) {
        File[] jars = mods.listFiles((dir, name) ->
                name.endsWith(".jar") || name.endsWith(".jar.disabled"));
        return jars == null ? 0 : jars.length;
    }

    private void openFolder(File folder) {
        open(folder, "Opened " + folder.getName());
    }

    private void openInstances() {
        open(instances, "Opened " + instances.getPath());
    }

    private void open(File folder, String said) {
        try {
            if (!Desktop.isDesktopSupported()) {
                note = "This machine cannot open a folder from the game.";
                return;
            }
            Desktop.getDesktop().open(folder);
            note = said;
        } catch (Exception error) {
            note = "Could not open " + folder.getPath() + ": " + error.getMessage();
        }
    }

    @Override
    protected String footer() {
        return "Enter opens its folder. Installing is AClient's job.";
    }
}
