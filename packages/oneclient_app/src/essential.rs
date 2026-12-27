use oneclient_content::packages::ProviderId;

use crate::i18n::t;

#[derive(Debug, Clone, Copy)]
pub struct EssentialPackage {
    pub provider: ProviderId,
    pub project_id: &'static str,
    pub name: &'static str,
    pub disable_body: fn() -> &'static str,
    pub remove_body: fn() -> &'static str,
}

impl PartialEq for EssentialPackage {
    fn eq(&self, other: &Self) -> bool {
        self.provider == other.provider && self.project_id == other.project_id
    }
}

impl Eq for EssentialPackage {}

/// Poly+, kept only so the code that names it still compiles while the guard around it is
/// unwound. It is not in [`ESSENTIAL_PACKAGES`], so nothing guards it and nothing offers it.
pub const POLYPLUS: EssentialPackage = EssentialPackage {
    provider: ProviderId::Modrinth,
    project_id: "Iw9mZi4a",
    name: "Poly+",
    disable_body: || t("oneclient.essential.polyplus.disable_body"),
    remove_body: || t("oneclient.essential.polyplus.remove_body"),
};

/// Nothing is essential in AClinte.
///
/// This list held Poly+, OneClient's cosmetics and playtime mod, and the launcher guarded it:
/// it warned before switching it off and explained what would break. That mod is theirs, it
/// ships their HUD and their config library with it, and Ahmed's rule is that anything of
/// theirs inside our game is a bug. So the list is empty, and the guard code that reads it
/// never finds anything to guard.
pub const ESSENTIAL_PACKAGES: &[EssentialPackage] = &[];

pub fn lookup(provider: ProviderId, package_id: &str) -> Option<&'static EssentialPackage> {
    ESSENTIAL_PACKAGES
        .iter()
        .find(|package| package.provider == provider && package.project_id == package_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_is_essential() {
        // Their mods are not dependencies of ours. The list stays empty on purpose.
        assert!(lookup(ProviderId::Modrinth, "Iw9mZi4a").is_none());
        assert!(lookup(ProviderId::CurseForge, "Iw9mZi4a").is_none());
    }

    #[test]
    fn ordinary_packages_are_not_guarded() {
        assert!(lookup(ProviderId::Modrinth, "AibBIVmj").is_none());
    }
}
