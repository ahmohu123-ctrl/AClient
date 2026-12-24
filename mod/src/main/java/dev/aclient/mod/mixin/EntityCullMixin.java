package dev.aclient.mod.mixin;

import dev.aclient.mod.AClientOptimizations;
import net.minecraft.client.render.Frustum;
import net.minecraft.client.render.entity.EntityRenderDispatcher;
import net.minecraft.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * The optimizer's smart entity culling: while its switch is on, an entity past the cull
 * distance is not drawn at all. The game asks this before it draws one, so answering no
 * is the whole of the saving, and every skip is counted.
 */
@Mixin(EntityRenderDispatcher.class)
public abstract class EntityCullMixin {
    @Inject(method = "shouldRender", at = @At("HEAD"), cancellable = true, require = 0)
    private void aclient$cull(Entity entity, Frustum frustum, double x, double y, double z,
                              CallbackInfoReturnable<Boolean> info) {
        if (AClientOptimizations.skipEntity(entity, x, y, z)) {
            info.setReturnValue(false);
        }
    }
}
