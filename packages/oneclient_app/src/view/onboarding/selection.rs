use std::collections::HashSet;

use oneclient_core::BundleArchive;
pub(crate) use oneclient_core::clusters::{
    is_default_bundle, is_default_file, is_performance_project, is_renderer_project,
    set_archive_selected,
};

use crate::hooks::ClusterBundles;
pub(crate) use crate::hooks::{UNCREATED_CLUSTER, bundle_plan, bundle_taken, pkg_key};

pub fn default_selection(
    items: &[ClusterBundles],
    opted_in_categories: Option<&[String]>,
) -> HashSet<String> {
    let mut selected = HashSet::new();
    // Read once per selection: a card below the fast renderer's line gets the safe set, and
    // so does a card that could not be read at all.
    let renderer = oneclient_core::gpu::detect_cached().renderer.allows_renderer_mods();

    for cb in items {
        for archive in &cb.archives {
            // The first run installs the performance set and nothing else: the player has
            // never played anything here and cannot judge a mod list. Everything else in the
            // catalogue stays where it is, off, for anyone who goes looking for it.
            let performance = archive.manifest.category.trim().eq_ignore_ascii_case("performance");
            let opted_in = category_opted_in(archive, opted_in_categories);
            if !performance && !opted_in {
                continue;
            }
            // Our own list decides what the first run installs. A category somebody opted
            // into keeps everything it ships, because that is their choice and not ours.
            let curated = performance && !opted_in;
            for file in &archive.manifest.files {
                // On our own list a jar goes in even when the catalogue hides it from the
                // list, because that is how a required library is shipped: Fabric API is
                // hidden, and a game without it does not start.
                let project = file.kind.package_id();
                let wanted = if curated {
                    file.enabled
                        && is_performance_project(&project)
                        && (renderer || !is_renderer_project(&project))
                } else {
                    is_default_file(file)
                };
                if wanted {
                    selected.insert(pkg_key(
                        cb.cluster.id,
                        &archive.manifest.name,
                        &file.kind.package_id(),
                    ));
                }
            }
        }
    }

    selected
}

fn category_opted_in(archive: &BundleArchive, opted_in: Option<&[String]>) -> bool {
    let Some(categories) = opted_in else {
        return false;
    };
    let category = archive.manifest.category.trim();
    if category.is_empty() {
        return false;
    }
    categories.iter().any(|c| c.eq_ignore_ascii_case(category))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::view::onboarding::test_support::{archive, cluster, file};
    use oneclient_db::models::OverrideType;

    /// Sodium and Fabric API are on our list, "qol-a" is not.
    const KEPT: &str = "AANobbMI";
    const KEPT_DEP: &str = "P7dR8mSH";
    const NOT_OURS: &str = "qol-a";

    fn catalog() -> Vec<ClusterBundles> {
        vec![ClusterBundles {
            cluster: cluster(1),
            archives: vec![
                archive(
                    "Performance",
                    true,
                    vec![
                        file(KEPT, true, false),
                        file(KEPT_DEP, true, false),
                        file(NOT_OURS, true, false),
                    ],
                ),
                archive("QoL", true, vec![file("qol-b", true, false)]),
                archive("PvP", false, vec![file("pvp-a", true, false)]),
            ],
        }]
    }

    #[test]
    fn only_the_jars_on_our_list_are_installed_by_default() {
        let selected = default_selection(&catalog(), None);

        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [Performance]", KEPT)));
        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [Performance]", KEPT_DEP)));
        assert!(!selected.contains(&pkg_key(
            1,
            "AClinte 1.21.11 Fabric [Performance]",
            NOT_OURS
        )));
    }

    #[test]
    fn bundles_we_did_not_choose_are_not_installed_by_default() {
        let selected = default_selection(&catalog(), None);

        assert!(!selected.iter().any(|k| k.contains("[QoL]")));
        assert!(!selected.iter().any(|k| k.contains("[PvP]")));
    }

    #[test]
    fn a_category_somebody_opted_into_keeps_its_whole_bundle() {
        let cats = vec!["QoL".to_string()];
        let selected = default_selection(&catalog(), Some(&cats));

        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [QoL]", "qol-b")));
        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [Performance]", KEPT)));
    }

    #[test]
    fn migrated_category_match_ignores_case() {
        let cats = vec!["qol".to_string()];
        let selected = default_selection(&catalog(), Some(&cats));

        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [QoL]", "qol-b")));
    }

    #[test]
    fn hidden_files_are_never_selected() {
        let items = vec![ClusterBundles {
            cluster: cluster(1),
            archives: vec![archive(
                "Performance",
                true,
                vec![file(KEPT, true, false), file(KEPT_DEP, true, true)],
            )],
        }];
        let selected = default_selection(&items, None);

        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [Performance]", KEPT)));
        assert!(!selected.contains(&pkg_key(
            1,
            "AClinte 1.21.11 Fabric [Performance]",
            KEPT_DEP
        )));
    }

    #[test]
    fn selection_is_per_cluster() {
        let items = [
            ClusterBundles {
                cluster: cluster(1),
                archives: vec![archive("Performance", true, vec![file(KEPT, true, false)])],
            },
            ClusterBundles {
                cluster: cluster(2),
                archives: vec![archive("Performance", true, vec![file(KEPT, true, false)])],
            },
        ];
        let selected = default_selection(&items, None);

        assert!(selected.contains(&pkg_key(1, "AClinte 1.21.11 Fabric [Performance]", KEPT)));
        assert!(selected.contains(&pkg_key(2, "AClinte 1.21.11 Fabric [Performance]", KEPT)));
    }
}
