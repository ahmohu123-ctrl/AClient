//! What a jar in the instance needs before the game can start.
//!
//! Our in-game client declares Fabric API as a required dependency. The loader is right
//! to refuse without it, but the player meets that refusal as a wall of text after the
//! game has been starting for a minute, and the launcher only learns about it from the
//! crash output. This runs a moment before the launch instead: it reads what the jars in
//! the instance actually declare, and installs what is missing from the provider the
//! launcher already uses, pinned to this instance's own Minecraft version and loader.
//!
//! It only installs something a jar in the instance asked for. It never guesses, and when
//! it cannot install something it returns one plain line rather than blocking the launch.

use std::collections::BTreeSet;
use std::path::Path;

use oneclient_common::domain::{GameLoader, ProviderId};
use oneclient_content::ContentCtx;
use oneclient_content::packages::local_manifest::{read_jar_depends, read_jar_mod_id};
use oneclient_content::packages::store::PackageStore;

/// The provider project every Fabric module arrives inside.
const FABRIC_API_PROJECT: &str = "fabric-api";
const FABRIC_API_ID: &str = "fabric-api";

/// Dependencies that are not mods: the game, Java and the loader itself. A wrong one of
/// those is not something a jar can fix, and the loader refuses long before a launch.
fn is_mod_dependency(id: &str) -> bool {
    !matches!(id, "minecraft" | "java" | "fabricloader" | "fabric-loader" | "quilt_loader")
}

/// Whether the jars already present satisfy `id`.
///
/// Fabric API ships its modules as jars inside its own jar, so a jar that asks for
/// `fabric-key-binding-api-v1` is satisfied by `fabric-api` being installed.
fn satisfied(id: &str, installed: &BTreeSet<String>) -> bool {
    installed.contains(id) || (id.starts_with("fabric-") && installed.contains(FABRIC_API_ID))
}

/// Every jar in the folder, ignoring the ones a switch has turned off.
async fn jars_in(mods_dir: &Path) -> Vec<std::path::PathBuf> {
    let Ok(mut entries) = tokio::fs::read_dir(mods_dir).await else {
        return Vec::new();
    };
    let mut jars = Vec::new();
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        let is_jar = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("jar"));
        if is_jar {
            jars.push(path);
        }
    }
    jars
}

/// Installs Fabric API into the instance when a jar there asks for it and it is absent.
///
/// Returns the one line worth writing to the launch log, or `None` when there was nothing
/// to do - so an ordinary launch reads nothing, asks nobody and installs nothing.
pub async fn ensure_fabric_api(
    mods_dir: &Path,
    cluster_id: i64,
    mc_version: &str,
    loader: GameLoader,
    ctx: &ContentCtx,
) -> Option<String> {
    let jars = jars_in(mods_dir).await;
    if jars.is_empty() {
        return None;
    }

    let mut installed = BTreeSet::new();
    let mut wanted = BTreeSet::new();
    for jar in &jars {
        if let Some(meta) = read_jar_mod_id(jar).await
            && !meta.id.is_empty()
        {
            installed.insert(meta.id);
        }
        for id in read_jar_depends(jar).await {
            if is_mod_dependency(&id) {
                wanted.insert(id);
            }
        }
    }

    let missing: Vec<&String> = wanted.iter().filter(|id| !satisfied(id, &installed)).collect();
    if missing.is_empty() {
        return None;
    }
    // Only the one dependency this launcher knows how to install is acted on; anything
    // else is named and left, because installing a guess is worse than a clear refusal.
    if !missing.iter().any(|id| id.starts_with("fabric-")) {
        return Some(format!(
            "mods: {} is required by an installed jar and is not in this instance",
            missing.iter().map(|id| id.as_str()).collect::<Vec<_>>().join(", ")
        ));
    }

    let provider = match ctx.providers.get(ProviderId::Modrinth) {
        Ok(provider) => provider,
        Err(err) => return Some(format!("mods: Fabric API is missing and Modrinth is unreachable: {err}")),
    };

    let version_id = match provider
        .list_versions(FABRIC_API_PROJECT, Some(mc_version), Some(loader), 0, 1, ctx)
        .await
    {
        Ok(page) => match page.items.first() {
            Some(version) => version.version_id.clone(),
            None => {
                return Some(format!(
                    "mods: Fabric API is missing and Modrinth publishes no build for Minecraft {mc_version}"
                ));
            }
        },
        Err(err) => return Some(format!("mods: could not look up Fabric API: {err}")),
    };

    let version = match provider.get_version(FABRIC_API_PROJECT, &version_id, ctx).await {
        Ok(version) => version,
        Err(err) => return Some(format!("mods: could not read the Fabric API build: {err}")),
    };
    let project = match provider.get_project(FABRIC_API_PROJECT, ctx).await {
        Ok(project) => project,
        Err(err) => return Some(format!("mods: could not read the Fabric API project: {err}")),
    };

    match PackageStore::install_to_cluster(
        ProviderId::Modrinth,
        &project,
        &version,
        cluster_id,
        false,
        false,
        None,
        ctx,
    )
    .await
    {
        Ok(_) => Some(format!(
            "mods: Fabric API {} installed for Minecraft {mc_version}, because a jar in this instance requires it",
            version.version_number
        )),
        Err(err) => Some(format!(
            "mods: Fabric API is required by a jar in this instance and could not be installed: {err}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(ids: &[&str]) -> BTreeSet<String> {
        ids.iter().map(|id| id.to_string()).collect()
    }

    #[test]
    fn a_fabric_module_is_satisfied_by_the_api_jar() {
        let installed = set(&["apexmenu", "fabric-api"]);
        assert!(satisfied("fabric-key-binding-api-v1", &installed));
        assert!(satisfied("fabric-api", &installed));
        assert!(!satisfied("fabric-lifecycle-events-v1", &set(&["apexmenu"])));
    }

    #[test]
    fn the_game_and_the_loader_are_not_mod_dependencies() {
        assert!(!is_mod_dependency("minecraft"));
        assert!(!is_mod_dependency("java"));
        assert!(!is_mod_dependency("fabricloader"));
        assert!(is_mod_dependency("fabric-api"));
        assert!(is_mod_dependency("sodium"));
    }
}
