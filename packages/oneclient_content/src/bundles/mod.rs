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
