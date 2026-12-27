pub const DUMMY_REPLACE_NEWLINE: &str = "\n";

pub const MICROSOFT_CLIENT_ID: &str = "9419b7ee-1448-4d1b-b52a-550d8f36ab56";
pub const MINECRAFT_SCOPES: &str = "XboxLive.SignIn XboxLive.offline_access";
pub const CURSEFORGE_API_KEY: &str = "$2a$10$6utA1UNSmFPrE/Lh7b7ndeeGmiOkjKNY8kpFB0fsmE/d42ZAfFgCe";
pub const DISCORD_CLIENT_ID: &str = "1426999264633946334";

pub const MODRINTH_API_URL: &str = "https://api.modrinth.com";
pub const MODRINTH_CDN_PREFIX: &str = "https://cdn.modrinth.com/data/";
pub const CURSEFORGE_API_URL: &str = "https://api.curseforge.com/v1";
pub const CURSEFORGE_GAME_ID: u32 = 432;
pub const METADATA_API_URL: &str = "https://meta.polyfrost.org";
pub const MCLOGS_API_URL: &str = "https://api.mclo.gs/1";
pub const SKYCLIENT_BASE_URL: &str =
    "https://raw.githubusercontent.com/SkyblockClient/SkyblockClient-REPO/refs/heads/main/v1";
pub const META_URL_BASE: &str = "https://data-v2.polyfrost.org";
pub const TOS_URL: &str =
    "https://github.com/ahmohu123-ctrl/AClient/blob/fork-base/docs/TERMS.md";
pub const PRIVACY_URL: &str =
    "https://github.com/ahmohu123-ctrl/AClient/blob/fork-base/docs/PRIVACY.md";
pub const PLUS_BACKEND_URL: &str = "https://plus.polyfrost.org";
/// The known-crash list the assistant reads. The same file ships inside the launcher, so a
/// crash is explained with or without a network; this URL only refreshes it, and it points at
/// our own repository rather than another project's.
pub const CRASH_DATA_URL: &str =
    "https://raw.githubusercontent.com/ahmohu123-ctrl/AClient/fork-base/packages/oneclient_core/assets/crashes.json";

/// Where a player is sent when something goes wrong. It is our own tracker, not
/// another project's chat: an inherited invite is a support promise we cannot keep.
pub const ISSUES_URL: &str = "https://github.com/ahmohu123-ctrl/AClient/issues/new/choose";

/// Crash reports only ever go to a project we own. Upstream ships their own DSN here,
/// which would send our players' crashes to Polyfrost's Sentry project, so the default
/// is empty and a build that wants reporting sets its own address.
pub const SENTRY_DSN: &str = match option_env!("ACLIENT_SENTRY_DSN") {
    Some(dsn) => dsn,
    None => "",
};

pub const LAUNCHER_LABEL: &str = concat!(
    "AClinte v",
    env!("CARGO_PKG_VERSION"),
    cfg_select! {
        debug_assertions => " (debug)",
        _ => " (release)"
    }
);

pub const TARGET_OS: &str = cfg_select! {
    target_os = "windows" => "windows",
    target_os = "macos" => "osx",
    target_os = "linux" => "linux"
};

pub const NATIVE_ARCH: &str = cfg_select! {
    target_arch = "x86" => "32",
    target_arch = "x86_64" => "64",
    _ => "64"
};

pub const JAVA_BIN: &str = if cfg!(windows) { "javaw.exe" } else { "java" };

pub const ARCH_WIDTH: &str = if cfg!(target_pointer_width = "64") {
    "64"
} else {
    "32"
};

pub const LINE_ENDING: &str = if cfg!(windows) { "\r\n" } else { "\n" };
pub const CLASSPATH_SEPARATOR: &str = if cfg!(windows) { ";" } else { ":" };
