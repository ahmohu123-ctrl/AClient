mod error;
pub(crate) mod install;
mod manager;
mod manifest;
mod optional;
pub(crate) mod overrides;
pub(crate) mod polymrpack;
mod types;
mod updates;

pub use error::BundleError;
/// The jars AClinte installs without asking, by Modrinth project id.
///
/// The catalogue marks forty-four jars as the performance set and every bundle in it is
/// enabled in its own manifest, so the manifest cannot be the rule: a jar that arrives in
/// one of those bundles after a cluster was made would install on the manifest's word and
/// appear in a game nobody asked for it in. This list is the rule instead - it is what the
/// first run selects, and what the install path enforces afterwards.
pub const PERFORMANCE_PROJECTS: &[(&str, &str)] = &[
    ("AANobbMI", "Sodium - a new renderer, the single biggest frame rate gain"),
    ("PtjYWJkn", "Sodium Extra - more of the same renderer settings, on top of Sodium"),
    ("gvQqBUqZ", "Lithium - faster game logic, no change to what the game does"),
    ("uXXizFIs", "FerriteCore - uses less memory for the same world"),
    ("5ZwdcRci", "ImmediatelyFast - faster drawing of screens, text and particles"),
    ("NNAgCjsB", "EntityCulling - skips drawing entities hidden behind blocks"),
    ("TjSm1wrD", "ModernFix - faster startup and less memory"),
    ("ayPU0OHc", "Structure Layout Optimizer - reuses structure layouts instead of rebuilding them"),
    ("RSeLon5O", "Particle Core - cheaper particles"),
    ("OsnvQwPM", "Faster Shadow Mapper - cheaper shadow pass under Sodium"),
    ("zvNzKfGF", "Async Logger - keeps log writing off the game thread"),
    ("P7dR8mSH", "Fabric API - the library most of the above cannot start without"),
];

pub fn is_curated_project(project_id: &str) -> bool {
    PERFORMANCE_PROJECTS.iter().any(|(id, _)| *id == project_id)
}
/// The jars that belong to OneClient's own in-game side rather than to the game.
///
/// OneConfig, its UI library and the screens built on it arrive inside every bundle in
/// the catalogue as a *hidden* file, and a hidden file installs with any bundle that is
/// taken - so they reach a player without ever being offered. AClinte's in-game side is
/// its own build, so none of these may install by any path, hidden or not. The list is
/// by Modrinth project id, which is what the bundle manifests carry.
pub const PLATFORM_PROJECTS: &[(&str, &str)] = &[
    ("AibBIVmj", "OneConfig - OneClient's config mod and the screens it draws"),
    ("eHe8QhtD", "PolyCompose - OneConfig's UI library"),
    ("Iw9mZi4a", "PolyPlus - OneClient's HUD and menu layer"),
    ("99cGtHRy", "EclipseUI - OneClient's screen library"),
    ("Y8uFrUil", "ukulib - the library OneClient's HUD screens are built on"),
    ("hbSfT032", "Polydium - their Vulkan/OpenGL backend shim"),
    ("p8RJPJIC", "Ixeris - their render-thread and input patch"),
];

pub fn is_platform_project(project_id: &str) -> bool {
    PLATFORM_PROJECTS.iter().any(|(id, _)| *id == project_id)
}
pub use install::{
    can_undo_artifact, clusters_sharing_artifact, clusters_sharing_global_folders, delete_artifact,
    detach_undo_artifacts, effective_enabled, enabled_bundle_bytes, enabled_bundle_projects,
    extract_bundle_overrides_for_cluster, heal_bundle_activity, hidden_bundle_hashes,
    inherit_bundle_choices, install_bundle, install_cluster_bundles, install_enabled_bundle_files,
    install_package_from_bundle, list_cluster_bundle_overrides, on_user_disable_artifact,
    on_user_enable_artifact, on_user_remove_artifact, pending_bundle_choices,
    remove_artifact_from_cluster, set_artifact_enabled_to, set_bundle_choices,
    set_bundle_package_enabled, set_bundle_package_opt_in, set_bundle_package_override,
    set_bundle_package_overrides, set_bundle_package_removed, taken_bundle_names,
    wanted_bundle_files,
};
pub use manager::{Bundle, BundlesManager};
pub use manifest::BundleManifest as RemoteBundleManifest;
pub use optional::{
    PendingOptionalMod, pending_optional_mods, resolve_optional_mods, skip_optional_mods,
};
pub use overrides::bundle_override_paths;
pub(crate) use updates::compare_version_like;
pub use types::{
    ApplyBundleUpdatesResult, BundleArchive, BundleFile, BundleFileKind, BundleFileType,
    BundleManifest, BundleOptionalPackage, BundlePackageAddition, BundlePackageRemoval,
    BundlePackageUpdate, BundleUpdateCheckResult, BundleWithUpdateStatus, FileUpdateStatus,
};
pub use updates::{
    BUNDLE_APPLY_BUDGET, Prefetches, apply_bundle_updates, apply_bundle_updates_with,
    check_bundle_updates, cluster_has_bundle_content, get_bundles_with_update_status,
    prefetch_bundle_updates,
};
