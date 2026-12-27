//! The one graphics switch the crash assistant is allowed to offer.
//!
//! Sodium and the jars that sit in the render path with it need a card that speaks
//! OpenGL 4.5. Below that line the game does not run slowly, it dies at startup, so
//! the first thing a crash on such a card needs is a way out that does not involve
//! editing a mod list by hand. This card is that way out, and it works in both
//! directions: once the renderer is off and the driver has been updated, the next
//! crash offers it back. Nothing is deleted - the jars stay on disk, switched off,
//! and the switch is the same one the package manager writes.

use freya::prelude::*;

use oneclient_common::domain::ContentType;
use oneclient_core::BundleFileKind;
use oneclient_core::clusters::is_renderer_project;
use oneclient_events::GameCrash;

use crate::components::Button;
use crate::hooks::{
    ClusterAction, bundles_with_status_items, cluster_content_items, use_bundles_with_status,
    use_cluster_content, use_cluster_mutation, use_dispatch, use_settings_snapshot,
};
use crate::i18n::t;
use crate::theme::{colors, text_size};

use super::{CARD_PADDING, CARD_SPACING, CAUSE_LINE_H, KIND_LABEL_H, card, wrapped_lines};

pub(super) const RENDERER_BUTTON_H: f32 = 30.;

/// One jar the renderer switch has to move, named the way the bundle override table
/// names it so the mutation and the package manager agree.
#[derive(Clone, PartialEq, Eq)]
pub(super) struct RendererTarget {
    bundle_name: String,
    package_id: String,
    manifest_default: bool,
}

#[derive(Clone, PartialEq, Eq)]
pub(super) enum RendererOffer {
    /// The renderer is installed and this crash points at it.
    TurnOff(Vec<RendererTarget>),
    /// We turned it off after an earlier crash and the cluster still has it switched off.
    TurnOn(Vec<RendererTarget>),
}

impl RendererOffer {
    fn sentence(&self) -> &'static str {
        match self {
            Self::TurnOff(_) => t("crash.renderer.off"),
            Self::TurnOn(_) => t("crash.renderer.on"),
        }
    }

    fn button(&self) -> &'static str {
        match self {
            Self::TurnOff(_) => t("crash.renderer.off.button"),
            Self::TurnOn(_) => t("crash.renderer.on.button"),
        }
    }

    fn action(&self, cluster_id: i64) -> ClusterAction {
        let (targets, enabled) = match self {
            Self::TurnOff(targets) => (targets, false),
            Self::TurnOn(targets) => (targets, true),
        };

        ClusterAction::Batch(
            targets
                .iter()
                .map(|target| ClusterAction::SetBundlePackageEnabled {
                    cluster_id,
                    bundle_name: target.bundle_name.clone(),
                    package_id: target.package_id.clone(),
                    enabled,
                    manifest_default: target.manifest_default,
                })
                .collect(),
        )
    }

    fn targets(&self) -> &[RendererTarget] {
        match self {
            Self::TurnOff(targets) | Self::TurnOn(targets) => targets,
        }
    }

    pub(super) fn height(&self) -> f32 {
        CARD_PADDING * 2.
            + KIND_LABEL_H
            + CARD_SPACING
            + wrapped_lines(self.sentence()) * CAUSE_LINE_H
            + CARD_SPACING
            + RENDERER_BUTTON_H
    }
}

/// Decides whether this crash gets the switch at all, and in which direction.
///
/// The installed mod list is the state: a bundle package that is switched off is not
/// in the cluster's mods folder, so its presence is the answer to "is the renderer on".
/// The offer to turn it back appears only for a cluster we turned it off on - a machine
/// that never had it (an old card, a cluster with a hand-picked list) is not nagged.
pub(super) fn use_renderer_offer(crash: &GameCrash) -> Option<RendererOffer> {
    let cluster_id = crash.cluster_id;
    let bundles = use_bundles_with_status(cluster_id);
    let content = use_cluster_content(cluster_id, ContentType::Mod);
    let settings = use_settings_snapshot();

    let installed = cluster_content_items(&content);
    let renderer_installed = installed
        .iter()
        .any(|item| item.enabled && item.project_id.as_deref().is_some_and(is_renderer_project));

    let mut targets = Vec::new();
    for bundle in bundles_with_status_items(&bundles) {
        let bundle_name = bundle.archive.manifest.name.clone();
        for (file, _) in &bundle.files {
            let BundleFileKind::Managed { project_id, .. } = &file.kind else {
                continue;
            };
            if !is_renderer_project(project_id) {
                continue;
            }
            targets.push(RendererTarget {
                bundle_name: bundle_name.clone(),
                package_id: project_id.clone(),
                manifest_default: file.enabled && !file.hidden,
            });
        }
    }

    if renderer_installed {
        if targets.is_empty() || !mentions_renderer(crash) {
            return None;
        }
        return Some(RendererOffer::TurnOff(targets));
    }

    // The way back needs no catalogue: the jars we switched off are recorded, and that is
    // exactly what has to go back on.
    let recorded: Vec<RendererTarget> = settings
        .settings
        .renderer_off
        .iter()
        .filter(|jar| jar.cluster_id == cluster_id)
        .map(|jar| RendererTarget {
            bundle_name: jar.bundle_name.clone(),
            package_id: jar.package_id.clone(),
            manifest_default: jar.manifest_default,
        })
        .collect();

    (!recorded.is_empty()).then_some(RendererOffer::TurnOn(recorded))
}

/// Whether the crash is about the render path. The mod list is the reliable half: a
/// crash that names one of the renderer jars is a renderer crash whatever the log says.
/// The log half is deliberately narrow - a driver error, a GL context, a pixel format -
/// so an ordinary mod crash does not get offered a graphics switch.
fn mentions_renderer(crash: &GameCrash) -> bool {
    const RENDERER_NAMES: &[&str] = &[
        "sodium",
        "immediatelyfast",
        "entityculling",
        "particlecore",
        "particle core",
        "shadow mapper",
    ];
    const RENDER_PATH: &[&str] = &[
        "opengl",
        "glfw",
        "pixel format",
        "wgl",
        "gl_out_of_memory",
        "graphics driver",
        "renderer",
    ];

    let named = crash.mod_issues.iter().flat_map(|issue| {
        std::iter::once(&issue.target).chain(issue.sources.iter())
    });
    for suspect in named {
        let hay = format!(
            "{} {}",
            suspect.name,
            suspect.id.clone().unwrap_or_default()
        )
        .to_lowercase();
        if RENDERER_NAMES.iter().any(|name| hay.contains(name)) {
            return true;
        }
    }

    let mut log = String::new();
    if let Some(cause) = &crash.cause {
        log.push_str(cause);
        log.push('\n');
    }
    for line in &crash.excerpt {
        log.push_str(line);
        log.push('\n');
    }
    let log = log.to_lowercase();
    RENDER_PATH.iter().any(|needle| log.contains(needle))
}

#[derive(PartialEq)]
pub(super) struct RendererCard {
    pub cluster_id: i64,
    pub offer: RendererOffer,
}

impl Component for RendererCard {
    fn render(&self) -> impl IntoElement {
        let mutation = use_cluster_mutation();
        let dispatch = use_dispatch();
        let cluster_id = self.cluster_id;
        let action = self.offer.action(cluster_id);
        let turning_off = matches!(self.offer, RendererOffer::TurnOff(_));
        let switched: Vec<oneclient_core::settings::RendererOffJar> = self
            .offer
            .targets()
            .iter()
            .map(|target| oneclient_core::settings::RendererOffJar {
                cluster_id,
                bundle_name: target.bundle_name.clone(),
                package_id: target.package_id.clone(),
                manifest_default: target.manifest_default,
            })
            .collect();

        card()
            .spacing(CARD_SPACING)
            .child(
                label()
                    .text(t("crash.renderer.title"))
                    .font_size(text_size(11.))
                    .color(colors::fg_secondary()),
            )
            .child(
                label()
                    .text(self.offer.sentence())
                    .font_size(text_size(13.))
                    .color(colors::fg_primary()),
            )
            .child(
                Button::new()
                    .small()
                    .on_press(move |_| {
                        mutation.mutate(action.clone());
                        // The overrides carry the state. This is only the memory of what we
                        // switched off and on which driver, so both the crash dialog and the
                        // settings row can offer it back after a driver update.
                        let jars = switched.clone();
                        let driver = oneclient_core::gpu::detect_cached().driver;
                        dispatch.edit_settings(move |settings| {
                            settings
                                .renderer_off
                                .retain(|jar| jar.cluster_id != cluster_id);
                            if turning_off {
                                settings.renderer_off.extend(jars);
                                settings.renderer_off_driver = driver;
                            } else if settings.renderer_off.is_empty() {
                                settings.renderer_off_driver = None;
                            }
                        });
                    })
                    .text(self.offer.button()),
            )
    }
}
