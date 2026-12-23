package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientHud;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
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
@Mixin(GameMenuScreen.class)
public abstract class PauseScreenMixin extends Screen {
    private PauseScreenMixin() {
        super(Text.empty());
    }

    @Inject(method = "render", at = @At("TAIL"))
    private void aclient$drawReadout(DrawContext context, int mouseX, int mouseY, float delta, CallbackInfo info) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.options.hudHidden) {
            return;
        }
        int x = 6;
        int y = 6;
        String fps = "FPS: " + AClientHud.fps();
        int ping = AClientHud.ping();
        String latency = ping < 0 ? "Ping: -" : "Ping: " + ping + "ms";
        int width = Math.max(this.textRenderer.getWidth(fps), this.textRenderer.getWidth(latency)) + 12;
        context.fill(x, y, x + width, y + 30, 0xB0000000);
        context.drawText(this.textRenderer, fps, x + 6, y + 5, 0xFFE8F6FF, false);
        context.drawText(this.textRenderer, latency, x + 6, y + 17, 0xFF9FD8FF, false);
    }
}
