package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientConfig;
import dev.aclient.mod.AClientPauseScreen;
import dev.aclient.mod.AClientTitleScreen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Escape opens AClient's pause menu instead of the game's own, because the game's own
 * cannot be styled and AClient's is the one the player is meant to see. The switch in
 * AClient Settings turns this off, and then Escape behaves exactly as vanilla.
 */
@Mixin(MinecraftClient.class)
public abstract class PauseSwapMixin {
    @Inject(method = "setScreen", at = @At("HEAD"), cancellable = true)
    private void aclient$swapPauseScreen(Screen screen, CallbackInfo info) {
        if (!(screen instanceof GameMenuScreen) || !AClientConfig.pauseMenu()) {
            return;
        }
        MinecraftClient client = (MinecraftClient) (Object) this;
        info.cancel();
        client.setScreen(new AClientPauseScreen());
    }

    /**
     * The game's own title screen is replaced by AClient's, which is the one the player
     * is meant to see: his header, the account and the mods really loaded, and his seven
     * rows. The switch in AClient Settings turns it off and the game's own menu returns.
     * The swap ignores AClient's own screen, so setting it does not loop.
     */
    @Inject(method = "setScreen", at = @At("HEAD"), cancellable = true)
    private void aclient$swapTitleScreen(Screen screen, CallbackInfo info) {
        if (!(screen instanceof TitleScreen) || screen instanceof AClientTitleScreen
                || !AClientConfig.titleScreen()) {
            return;
        }
        MinecraftClient client = (MinecraftClient) (Object) this;
        info.cancel();
        client.setScreen(new AClientTitleScreen());
    }
}
