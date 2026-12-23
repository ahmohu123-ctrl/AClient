package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientHud;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Puts AClient's readout on the pause screen: the frame rate the game is really
 * running at and the real latency of the connection, in the corner, every time the
 * player presses Escape.
 *
 * The full AClient pause menu replaces this screen's body in the next iteration; the
 * numbers are here first because they are the part that must never be invented.
 */
@Mixin(PauseScreen.class)
public abstract class PauseScreenMixin extends Screen {
    private PauseScreenMixin() {
        super(Component.empty());
    }

    @Inject(method = "render", at = @At("TAIL"))
    private void aclient$drawReadout(GuiGraphics graphics, int mouseX, int mouseY, float partialTick, CallbackInfo info) {
        Minecraft client = Minecraft.getInstance();
        if (client.options.hideGui) {
            return;
        }
        int x = 6;
        int y = 6;
        String fps = "FPS: " + AClientHud.fps();
        int ping = AClientHud.ping();
        String latency = ping < 0 ? "Ping: -" : "Ping: " + ping + "ms";
        int width = Math.max(this.font.width(fps), this.font.width(latency)) + 12;
        graphics.fill(x, y, x + width, y + 30, 0xB0000000);
        graphics.drawString(this.font, fps, x + 6, y + 5, 0xFFE8F6FF, false);
        graphics.drawString(this.font, latency, x + 6, y + 17, 0xFF9FD8FF, false);
    }
}
