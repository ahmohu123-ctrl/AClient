package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientLightCache;
import net.minecraft.client.render.LightmapTextureManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * The optimizer's dynamic lighting cache: while its switch is on, a frame whose light
 * inputs have not changed reuses the lightmap texture instead of rebuilding it.
 */
@Mixin(LightmapTextureManager.class)
public abstract class LightmapCacheMixin {
    // require = 0: if the game ever renames this method the panel keeps working and
    // the skip counter stays at zero, which is the truth, instead of the game failing
    // to open.
    @Inject(method = "update(F)V", at = @At("HEAD"), cancellable = true, require = 0)
    private void aclient$reuseLightmap(float delta, CallbackInfo info) {
        if (AClientLightCache.reuse((LightmapTextureManager) (Object) this, delta)) {
            info.cancel();
        }
    }
}
