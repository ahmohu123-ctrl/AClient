package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientHud;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * A marker file in the game's run folder asks the client to leave the world and stand on
 * the title screen, so the title can be photographed by the process that already
 * photographs the pause card without walking a menu with simulated keystrokes. The call
 * is the one the Disconnect row ends in. The marker is deleted before the call, so it can
 * only ever ask once.
 */
@Mixin(MinecraftClient.class)
public abstract class TitleMarkerMixin {
    private static final String MARKER = "aclient-quit-to-title.marker";

    @Inject(method = "tick", at = @At("HEAD"))
    private void aclient$titleMarker(CallbackInfo info) {
        MinecraftClient client = (MinecraftClient) (Object) this;
        if (client.world == null || client.currentScreen != null) {
            return;
        }
        Path marker = client.runDirectory.toPath().resolve(MARKER);
        if (!Files.exists(marker)) {
            return;
        }
        try {
            Files.deleteIfExists(marker);
        } catch (Exception ignored) {
            return;
        }
        AClientHud.log("AClient leaving the world to the title screen on the marker");
        client.disconnect(new TitleScreen(), false);
    }
}
