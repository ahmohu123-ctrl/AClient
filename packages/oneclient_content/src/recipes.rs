//! Role recipes: what a "make me an RPG pack" request resolves to.
//!
//! A recipe is a list of roles in a fixed order, and each role carries its candidates
//! already ranked, each with the Fabric release it has on a given Minecraft version.
//! The pick is the first candidate for a role that has a release on the version the
//! player asked for, that has not already been chosen for an earlier role.
//!
//! Two rules matter more than the rest, and both come from the recipes themselves:
//! one mod per role, and a role that cannot be filled is reported with its reason
//! rather than filled with a substitute. A player asking for a quiet horror pack and
//! getting a survival pack with the horror swapped out would never know.
//!
//! The data is embedded, not fetched: a recipe is a decision made once and reviewed,
//! and a network round trip at request time could only change it silently.

use std::collections::BTreeMap;
use std::collections::HashSet;

use serde::Deserialize;

pub const RPG: &str = include_str!("../data/recipes/rpg.json");
pub const SURVIVAL: &str = include_str!("../data/recipes/survival.json");

#[derive(Debug, Clone, Deserialize)]
pub struct Recipe {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub loader: String,
    #[serde(default)]
    pub roles: Vec<Role>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Role {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub why: String,
    #[serde(default)]
    pub order: u32,
    #[serde(default)]
    pub candidates: Vec<Candidate>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Candidate {
    pub rank: u32,
    pub project_id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// Release version per Minecraft version. A version that is present with no value
    /// is a version the candidate was checked on and has no release for, which is a
    /// different thing from a version that was never checked.
    #[serde(default)]
    pub fabric_release: BTreeMap<String, Option<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Picked {
    pub role: String,
    pub label: String,
    pub project_id: String,
    pub title: String,
    pub description: String,
    /// The mod version to install, as the recipe recorded it.
    pub version: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmptyRole {
    pub role: String,
    pub label: String,
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Collection {
    pub picked: Vec<Picked>,
    pub empty: Vec<EmptyRole>,
}

impl Collection {
    #[must_use]
    pub fn project_ids(&self) -> Vec<String> {
        self.picked
            .iter()
            .map(|picked| picked.project_id.clone())
            .collect()
    }
}

/// A recipe that does not parse is a broken build, not a runtime condition: the data
/// is compiled in, so it is checked by a test rather than handled at request time.
pub fn parse(json: &str) -> Recipe {
    serde_json::from_str(json).expect("the embedded recipe parses")
}

/// Every ready-made pack the launcher offers, in the order it lists them.
#[must_use]
pub fn all() -> Vec<(&'static str, &'static str, Recipe)> {
    vec![
        ("rpg", "RPG", parse(RPG)),
        ("survival", "Survival", parse(SURVIVAL)),
    ]
}

/// One pack by id, for a caller that holds the id rather than the data.
#[must_use]
pub fn get(id: &str) -> Option<Recipe> {
    all()
        .into_iter()
        .find(|(pack_id, _, _)| *pack_id == id)
        .map(|(_, _, recipe)| recipe)
}

/// Resolve a recipe for one Minecraft version.
#[must_use]
pub fn resolve(recipe: &Recipe, mc_version: &str) -> Collection {
    let mut roles: Vec<&Role> = recipe.roles.iter().collect();
    roles.sort_by_key(|role| role.order);

    let mut taken: HashSet<&str> = HashSet::new();
    let mut collection = Collection::default();

    for role in roles {
        let mut candidates: Vec<&Candidate> = role.candidates.iter().collect();
        candidates.sort_by_key(|candidate| candidate.rank);

        let chosen = candidates.iter().find(|candidate| {
            !taken.contains(candidate.project_id.as_str())
                && candidate
                    .fabric_release
                    .get(mc_version)
                    .and_then(Option::as_deref)
                    .is_some()
        });

        match chosen {
            Some(candidate) => {
                taken.insert(candidate.project_id.as_str());
                collection.picked.push(Picked {
                    role: role.id.clone(),
                    label: role.label.clone(),
                    project_id: candidate.project_id.clone(),
                    title: candidate.title.clone(),
                    description: candidate.description.clone(),
                    version: candidate
                        .fabric_release
                        .get(mc_version)
                        .and_then(Clone::clone)
                        .unwrap_or_default(),
                });
            }
            None => {
                let checked = role
                    .candidates
                    .iter()
                    .any(|candidate| candidate.fabric_release.contains_key(mc_version));
                collection.empty.push(EmptyRole {
                    role: role.id.clone(),
                    label: role.label.clone(),
                    reason: if checked {
                        format!("no candidate has a release on {mc_version}")
                    } else {
                        format!("{mc_version} was never checked for this role")
                    },
                });
            }
        }
    }

    collection
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rpg() -> Recipe {
        parse(RPG)
    }

    fn survival() -> Recipe {
        parse(SURVIVAL)
    }

    #[test]
    fn both_recipes_parse_and_carry_their_roles() {
        assert_eq!(rpg().id, "rpg");
        assert_eq!(rpg().roles.len(), 13);
        assert_eq!(survival().id, "survival");
        assert_eq!(survival().roles.len(), 10);
    }

    #[test]
    fn the_newest_version_fills_every_role_of_both_collections() {
        let collection = resolve(&rpg(), "26.4.1");
        assert_eq!(collection.picked.len(), 13);
        assert!(collection.empty.is_empty());
        assert_eq!(collection.picked[0].title, "Origins: Legacy");
        assert_eq!(collection.picked[0].version, "1.12.21+26.4");

        let collection = resolve(&survival(), "26.4.1");
        assert_eq!(collection.picked.len(), 10);
        assert!(collection.empty.is_empty());
    }

    #[test]
    fn the_older_versions_resolve_too() {
        assert_eq!(resolve(&rpg(), "1.21.1").picked.len(), 13);
        assert_eq!(resolve(&survival(), "1.21.1").picked.len(), 10);
        assert_eq!(resolve(&survival(), "1.20.6").picked.len(), 10);
    }

    #[test]
    fn a_role_with_no_release_is_reported_not_substituted() {
        let collection = resolve(&rpg(), "1.20.6");
        assert_eq!(collection.picked.len(), 11);
        let empty: Vec<&str> = collection.empty.iter().map(|role| role.role.as_str()).collect();
        assert_eq!(empty, vec!["class_race", "bosses"]);
        assert!(
            collection.empty[0].reason.contains("1.20.6"),
            "the reason names the version: {}",
            collection.empty[0].reason
        );
    }

    #[test]
    fn one_mod_per_role_and_never_the_same_mod_twice() {
        let collection = resolve(&rpg(), "26.4.1");
        let ids = collection.project_ids();
        let unique: HashSet<&String> = ids.iter().collect();
        assert_eq!(unique.len(), ids.len(), "a mod was picked for two roles");
        assert_eq!(collection.picked.len(), rpg().roles.len());
    }

    #[test]
    fn a_version_nobody_checked_says_so() {
        let collection = resolve(&survival(), "1.19.4");
        assert!(collection.picked.is_empty());
        assert_eq!(collection.empty.len(), survival().roles.len());
        assert!(collection.empty[0].reason.contains("never checked"));
    }

    #[test]
    fn the_order_is_the_recipes_order_not_the_files() {
        let collection = resolve(&rpg(), "26.4.1");
        let orders: Vec<u32> = collection
            .picked
            .iter()
            .map(|picked| {
                rpg().roles
                    .iter()
                    .find(|role| role.id == picked.role)
                    .map(|role| role.order)
                    .unwrap_or(0)
            })
            .collect();
        let mut sorted = orders.clone();
        sorted.sort_unstable();
        assert_eq!(orders, sorted);
    }
}
