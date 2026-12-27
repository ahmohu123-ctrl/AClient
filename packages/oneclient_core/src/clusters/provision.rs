use std::str::FromStr;

use oneclient_db::dao::{bundle as bundle_dao, cluster as cluster_dao};

use crate::LauncherResult;
use crate::state::LauncherState;
use oneclient_common::domain::GameLoader;
use oneclient_common::version::format_mc_version;

use oneclient_cluster::Cluster;
use oneclient_cluster::CreateClusterOptions;

#[tracing::instrument(skip(state))]
pub async fn ensure_from_bundles(state: &LauncherState) -> LauncherResult<Vec<Cluster>> {
    let groups = bundle_dao::list_distinct_version_loaders(&state.services.db).await?;
    let mut created = Vec::new();

    // Bundles are another project's catalogue and they used to arrive as clusters nobody
    // asked for. A player with clusters already has what they need; one without gets the
    // single cluster `ensure_from_versions` makes, not one per bundle.
    if !state.clusters.list().await?.is_empty() {
        return Ok(created);
    }

    for group in groups {
        let Some(loader) = GameLoader::from_repr(group.mc_loader as u8) else {
            tracing::warn!(
                mc_version = %group.mc_version,
                mc_loader = group.mc_loader,
                "skipping bundle group with unknown loader"
            );
            continue;
        };

        if cluster_dao::find_by_version_loader(
            &state.services.db,
            &group.mc_version,
            group.mc_loader,
        )
        .await?
        .is_some()
        {
            continue;
        }

        let mc_version = group.mc_version.clone();
        let name = format!("{mc_version} {loader}");
        let global = state.settings.read().global_game_settings.clone();
        match state
            .clusters
            .create_provisioned(
                &global,
                {
                    let mut options = CreateClusterOptions::new(name, mc_version.clone(), loader);
                    // An AClinte-kind cluster takes the upstream bundle catalogue, which puts
                    // their mods - OneConfig, ChatTweaks, their voice chat - into a game we
                    // hand to a new player. Ours carries the performance set and nothing else.
                    options.kind = oneclient_cluster::ClusterKind::Modded;
                    options
                },
            )
            .await
        {
            Ok(Some(cluster)) => {
                tracing::info!(
                    cluster_id = cluster.id,
                    mc_version = %cluster.mc_version,
                    loader = %cluster.mc_loader,
                    "created cluster from bundle catalog"
                );
                created.push(cluster);
            }
            Ok(None) => {}
            Err(err) => {
                tracing::warn!(
                    mc_version = %mc_version,
                    loader = %loader,
                    error = %err,
                    "failed to create cluster for bundle group"
                );
            }
        }
    }

    Ok(created)
}

#[tracing::instrument(skip(state))]
pub async fn ensure_from_versions(state: &LauncherState) -> LauncherResult<Vec<Cluster>> {
    let mut metadata = state
        .versions
        .metadata(&state.services.requester.config().meta_url_base)
        .await;
    // Newest first, so the one cluster a new player gets is the newest version and not
    // whatever happens to be first in the list.
    metadata.sort_by(|a, b| {
        (b.major_version, b.minor_version, b.patch_version)
            .cmp(&(a.major_version, a.minor_version, a.patch_version))
    });
    let mut created = Vec::new();

    // One cluster is what a new player should meet, not a row of one per version. The
    // versions stay available behind New instance for anyone who wants another.
    if !state.clusters.list().await?.is_empty() {
        return Ok(created);
    }

    for entry in metadata {
        let Some(minor) = entry.minor_version else {
            continue;
        };
        let Some(loader_str) = entry.loader.as_deref() else {
            continue;
        };
        let Ok(loader) = GameLoader::from_str(loader_str) else {
            tracing::warn!(
                major = entry.major_version,
                minor,
                loader = loader_str,
                "skipping versions entry with unknown loader"
            );
            continue;
        };

        let mc_version = format_mc_version(entry.major_version, minor, entry.patch_version);

        if cluster_dao::find_by_version_loader(&state.services.db, &mc_version, loader as i64)
            .await?
            .is_some()
        {
            continue;
        }

        let name = format!("{mc_version} {loader}");
        let global = state.settings.read().global_game_settings.clone();
        match state
            .clusters
            .create_provisioned(
                &global,
                CreateClusterOptions::new(name, mc_version.clone(), loader),
            )
            .await
        {
            Ok(Some(cluster)) => {
                tracing::info!(
                    cluster_id = cluster.id,
                    mc_version = %cluster.mc_version,
                    loader = %cluster.mc_loader,
                    "created cluster from versions manifest"
                );
                created.push(cluster);
                // The list is sorted newest first, and one cluster is enough to start.
                break;
            }
            Ok(None) => {}
            Err(err) => {
                tracing::warn!(
                    mc_version = %mc_version,
                    loader = %loader,
                    error = %err,
                    "failed to create cluster for versions entry"
                );
            }
        }
    }

    Ok(created)
}
