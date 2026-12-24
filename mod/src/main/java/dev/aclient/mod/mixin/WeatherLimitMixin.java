package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientOptimizations;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.WeatherRendering;
import net.minecraft.client.render.state.WeatherRenderState;
import net.minecraft.util.math.Vec3d;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * The weather half of the particle and weather limiter: the rain and snow pass is
 * skipped while the switch is on, and the frames it skipped are counted.
 */
@Mixin(WeatherRendering.class)
public abstract class WeatherLimitMixin {
    @Inject(method = "renderPrecipitation", at = @At("HEAD"), cancellable = true, require = 0)
    private void aclient$skipWeather(VertexConsumerProvider vertexConsumers, Vec3d pos,
                                     WeatherRenderState state, CallbackInfo info) {
        if (AClientOptimizations.skipWeather()) {
            info.cancel();
        }
    }
}
