//! The ready-made packs, offered where the mods are: two cards that say what they
//! contain for this instance's Minecraft version and install it in one press.

use freya::prelude::*;

use crate::components::Button;
use crate::hooks::{use_cluster, use_dispatch};
use crate::theme::{colors, rounded, text_size};
use crate::ui::border_all_color;

#[derive(PartialEq)]
pub struct PackCards {
    pub cluster_id: i64,
}

impl Component for PackCards {
    fn render(&self) -> impl IntoElement {
        let dispatch = use_dispatch();
        let Some(cluster) = use_cluster(self.cluster_id) else {
            return rect().into_element();
        };

        let mut row = rect()
            .horizontal()
            .width(Size::fill())
            .spacing(12.)
            .padding(Gaps::new(0., 0., 12., 0.));

        for (id, label) in [("rpg", "RPG"), ("survival", "Survival")] {
            let (count, missing) = match oneclient_content::recipes::get(id) {
                Some(recipe) => {
                    let collection =
                        oneclient_content::recipes::resolve(&recipe, &cluster.mc_version);
                    (collection.picked.len(), collection.empty.len())
                }
                None => (0, 0),
            };
            let dispatch = dispatch.clone();
            let cluster_id = self.cluster_id;
            row = row.child(pack_card(
                label,
                count,
                missing,
                &cluster.mc_version,
                move || dispatch.install_pack(cluster_id, id),
            ));
        }

        row.into_element()
    }
}

fn pack_card(
    label: &str,
    count: usize,
    missing: usize,
    version: &str,
    on_add: impl Fn() + 'static,
) -> Element {
    let detail = if count == 0 {
        format!("No build for Minecraft {version} yet")
    } else if missing == 0 {
        format!("{count} mods, ready for Minecraft {version}")
    } else {
        format!("{count} mods for Minecraft {version} - {missing} roles have no build on it")
    };

    rect()
        .vertical()
        .width(Size::flex(1.))
        .spacing(8.)
        .padding(Gaps::new_all(14.))
        .corner_radius(rounded(12.))
        .background(colors::component_bg())
        .border(border_all_color(1., colors::component_border()))
        .child(
            label()
                .text(label.to_string())
                .font_size(text_size(16.))
                .font_weight(FontWeight::SEMI_BOLD)
                .color(colors::fg_primary()),
        )
        .child(
            label()
                .text(detail)
                .font_size(text_size(12.))
                .width(Size::fill())
                .color(colors::fg_secondary()),
        )
        .child(
            Button::new()
                .primary()
                .on_press(move |_| on_add())
                .text("Add to this instance"),
        )
        .into_element()
}
