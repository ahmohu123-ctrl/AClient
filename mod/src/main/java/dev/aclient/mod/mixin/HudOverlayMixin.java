package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientHud;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.hud.InGameHud;
import net.minecraft.client.render.RenderTickCounter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * AClient's overlay is drawn after the game's own HUD, in the same pass, so it sits on
 * the world the way the frame rate, the latency and the key hints are meant to: in the
 * corners, above the game's HUD and under any screen.
 */
@Mixin(InGameHud.class)
public abstract class HudOverlayMixin {
    @Inject(method = "render", at = @At("TAIL"))
    private void aclient$hudOverlay(DrawContext context, RenderTickCounter tickCounter, CallbackInfo info) {
        AClientHud.overlay(context);
    }
}
