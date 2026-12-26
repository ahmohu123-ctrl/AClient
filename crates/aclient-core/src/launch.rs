//! Building the command line and starting the game.
//!
//! The argument list is built from the version's own JSON rather than hard-coded,
//! so a new Minecraft version does not need a launcher release.

use crate::db::{Account, Instance};
use crate::java::JavaRuntime;
use crate::version::Prepared;
use crate::{db, paths, Error, Result};
use std::process::{Child, Command, Stdio};

pub struct LaunchPlan {
    pub program: String,
    pub args: Vec<String>,
    pub working_dir: std::path::PathBuf,
}

/// Java's offline UUID: MD5 of "OfflinePlayer:<name>", with the version and variant
/// bits set the way `UUID.nameUUIDFromBytes` sets them.
pub fn offline_uuid(name: &str) -> String {
    use md5::{Digest, Md5};
    let mut hasher = Md5::new();
    hasher.update(format!("OfflinePlayer:{name}").as_bytes());
    let mut bytes = hasher.finalize();
    bytes[6] = (bytes[6] & 0x0f) | 0x30;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &hex[0..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..32])
}

/// An argument is only passed when its own rules allow this machine. Mojang gates
/// macOS-only switches such as -XstartOnFirstThread this way, and a JVM handed one of
/// those refuses to start at all - which reads as the launcher being broken.
fn argument_allowed(object: &serde_json::Map<String, serde_json::Value>) -> bool {
    let Some(rules) = object.get("rules") else { return true };
    match serde_json::from_value::<Vec<crate::version::Rule>>(rules.clone()) {
        Ok(rules) => crate::version::allowed(&rules),
        // A rule shape we cannot read is not a licence to pass the argument.
        Err(_) => false,
    }
}

fn substitute(value: &str, instance: &Instance, account: &Account, prepared: &Prepared,
              assets_dir: &str, version_dir: &str, libraries_dir: &str) -> String {
    value
        .replace("${auth_player_name}", &account.name)
        .replace("${version_name}", &prepared.version_id)
        .replace("${game_directory}", &db::instance_dir(&instance.id).to_string_lossy())
        .replace("${assets_root}", assets_dir)
        .replace("${assets_index_name}", &prepared.asset_index)
        .replace("${auth_uuid}", &account.uuid.replace('-', ""))
        .replace("${auth_access_token}", "0")
        .replace("${user_type}", if account.kind == "microsoft" { "msa" } else { "legacy" })
        .replace("${version_type}", "release")
        // The natives live in a subfolder of the version, which is where they were
        // unpacked; the version folder itself holds no native library.
        .replace(
            "${natives_directory}",
            &std::path::Path::new(version_dir).join("natives").to_string_lossy(),
        )
        .replace("${launcher_name}", "AClient")
        .replace("${launcher_version}", env!("CARGO_PKG_VERSION"))
        // A version's own arguments carry -cp ${classpath}; leaving this empty is what
        // stopped the loader's main class from being found at all.
        .replace("${classpath}", &classpath_string(prepared))
        .replace("${library_directory}", libraries_dir)
        .replace("${classpath_separator}", if cfg!(windows) { ";" } else { ":" })
        .replace("${user_properties}", "{}")
        .replace("${clientid}", "0")
        .replace("${auth_xuid}", "0")
}

/// The class path as one string: the loader's libraries, Mojang's, then the client
/// jar itself, the order a version's own `${classpath}` expects.
fn classpath_string(prepared: &Prepared) -> String {
    let separator = if cfg!(windows) { ";" } else { ":" };
    let mut entries: Vec<String> = prepared
        .classpath
        .iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect();
    // A Forge-family install runs its own patched client jar, which it has already put
    // on the class path; the untouched vanilla jar must not be there as well.
    if prepared.loader_install.is_none() {
        entries.push(prepared.client_jar.to_string_lossy().to_string());
    }
    entries.join(separator)
}

/// Appends one line to the instance's own launch log. A launch that stops halfway -
/// while the loader installs, before java is ever started - says so in the file the
/// launcher and CI both read, instead of only in the window that was watching.
/// Empties the instance's launch log at the start of a launch, so what the file says
/// belongs to this attempt. Everything after this point appends.
pub fn restart_log(instance_dir: &std::path::Path) {
    let _ = std::fs::write(instance_dir.join("aclient-launch.log"), b"");
}

/// "Keep a copy of the game log": the log of the launch that is about to start
/// overwrites the last one, so the last one is copied into `logs/` first. Returns
/// the file it wrote, or nothing when there was no log to keep.
pub fn keep_log(instance_dir: &std::path::Path, stamp: &str) -> Option<String> {
    let log = instance_dir.join("aclient-launch.log");
    let text = std::fs::read_to_string(&log).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    let dir = instance_dir.join("logs");
    std::fs::create_dir_all(&dir).ok()?;
    let path = dir.join(format!("launch-{stamp}.log"));
    std::fs::write(&path, text).ok()?;
    Some(path.to_string_lossy().to_string())
}

pub fn note(instance_dir: &std::path::Path, line: &str) {
    use std::io::Write;
    let path = instance_dir.join("aclient-launch.log");
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "{line}");
    }
}

/// What the player set on the Settings screen. Every field is optional: anything
/// unset falls back to what the launcher does on its own, so a fresh install has
/// no settings row at all and still launches.
#[derive(Debug, Default, Clone)]
pub struct LaunchSettings {
    /// `-Xmx`, in megabytes.
    pub memory_mb: Option<u32>,
    /// Extra JVM arguments, split the way the player typed them.
    pub jvm_args: Vec<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fullscreen: bool,
}

pub fn plan(
    instance: &Instance,
    account: &Account,
    prepared: &Prepared,
    java: &JavaRuntime,
    settings: &LaunchSettings,
) -> Result<LaunchPlan> {
    let instance_dir = db::instance_dir(&instance.id);
    paths::touch(&instance_dir, |p| std::fs::create_dir_all(p))?;

    // The switches the in-game library could not perform while the game held its jars
    // open are applied here, where nothing is holding them.
    match crate::mods::apply_pending(&instance_dir) {
        Ok(changed) => {
            if let Some(line) = crate::mods::describe(&changed) {
                note(&instance_dir, &line);
            }
        }
        Err(error) => note(&instance_dir, &format!("mods: the switches could not be applied: {error}")),
    }

    let classpath = classpath_string(prepared);

    let version_dir = paths::versions().join(&prepared.version_id);
    let natives_dir = version_dir.join("natives");
    let assets_dir = prepared.assets_dir.to_string_lossy().to_string();
    let libraries_dir = paths::libraries().to_string_lossy().to_string();
    let version_dir_text = version_dir.to_string_lossy().to_string();

    let memory = settings.memory_mb.or(instance.memory_mb).unwrap_or(2048);

    let mut args: Vec<String> = vec![
        format!("-Xmx{memory}M"),
        "-Dfile.encoding=UTF-8".to_string(),
        format!("-Djava.library.path={}", natives_dir.to_string_lossy()),
        "-cp".to_string(),
        classpath.clone(),
    ];

    // The player's own JVM flags go before the main class, where the JVM reads them.
    for argument in &settings.jvm_args {
        args.push(argument.clone());
    }

    let mut game_args: Vec<String> = Vec::new();

    if let Some(arguments) = &prepared.version.arguments {
        for value in &arguments.jvm {
            match value {
                serde_json::Value::String(text) => args.push(substitute(
                    text, instance, account, prepared, &assets_dir, &version_dir_text, &libraries_dir)),
                serde_json::Value::Object(object) => {
                    if !argument_allowed(object) {
                        continue;
                    }
                    if let Some(text) = object.get("value") {
                        match text {
                            serde_json::Value::String(single) => args.push(substitute(
                                single, instance, account, prepared, &assets_dir, &version_dir_text, &libraries_dir)),
                            serde_json::Value::Array(list) => {
                                for item in list {
                                    if let Some(single) = item.as_str() {
                                        args.push(substitute(single, instance, account, prepared,
                                            &assets_dir, &version_dir_text, &libraries_dir));
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                }
                _ => {}
            }
        }

        for value in &arguments.game {
            match value {
                serde_json::Value::String(text) => game_args.push(substitute(
                    text, instance, account, prepared, &assets_dir, &version_dir_text, &libraries_dir)),
                serde_json::Value::Object(object) => {
                    if !argument_allowed(object) {
                        continue;
                    }
                    if let Some(serde_json::Value::String(single)) = object.get("value") {
                        game_args.push(substitute(single, instance, account, prepared,
                            &assets_dir, &version_dir_text, &libraries_dir));
                    }
                }
                _ => {}
            }
        }
    } else if let Some(legacy) = &prepared.version.minecraft_arguments {
        for token in legacy.split_whitespace() {
            game_args.push(substitute(token, instance, account, prepared,
                &assets_dir, &version_dir_text, &libraries_dir));
        }
    } else {
        return Err(Error::msg("this version has no launch arguments"));
    }

    // The game's window is the canvas every screen in the design is measured against:
    // his references are a wide window with the world visible around the panels, and at
    // the game's own 854x480 default the same card would cover half the screen. The
    // size is only a default - options.txt and the game's own video settings still win
    // once the player changes it.
    if !game_args.iter().any(|a| a == "--width") {
        let width = settings.width.unwrap_or(1280);
        let height = settings.height.unwrap_or(720);
        game_args.push("--width".to_string());
        game_args.push(width.to_string());
        game_args.push("--height".to_string());
        game_args.push(height.to_string());
    }
    // The player asked for the game to open fullscreen: the flag only reaches the
    // game when it is not already carrying one.
    if settings.fullscreen && !game_args.iter().any(|a| a == "--fullscreen") {
        game_args.push("--fullscreen".to_string());
    }

    args.push(prepared.version.main_class.clone());
    args.extend(game_args);

    Ok(LaunchPlan {
        program: java.path.clone(),
        args,
        working_dir: instance_dir,
    })
}

pub fn start(plan: &LaunchPlan) -> Result<Child> {
    let log_path = plan.working_dir.join("aclient-launch.log");
    // Appended, not created: the steps the launcher wrote before this point are the
    // evidence for what happened, and creating the file would throw them away.
    let log = paths::touch(&log_path, |p| {
        std::fs::OpenOptions::new().create(true).append(true).open(p)
    })?;
    let errors = log.try_clone()?;

    // Windows gives a process a command line of at most 32767 characters, and a
    // loader's class path and its ignore list can pass that - NeoForge's alone lists
    // every library it ships. Java reads its arguments from a file instead, so a long
    // one is handed over that way, well before the limit rather than at it.
    let command_len: usize = plan.program.len()
        + plan.args.iter().map(|argument| argument.len() + 3).sum::<usize>();
    let mut command = Command::new(&plan.program);
    if command_len > 20_000 {
        let args_file = plan.working_dir.join("aclient-java-args.txt");
        let text = plan
            .args
            .iter()
            .map(|argument| argfile_line(argument))
            .collect::<Vec<_>>()
            .join("\n");
        paths::touch(&args_file, |p| std::fs::write(p, &text))?;
        note(
            &plan.working_dir,
            &format!(
                "AClient: {command_len} characters of arguments, handed to Java in {}",
                args_file.display()
            ),
        );
        command.arg(format!("@{}", args_file.display()));
    } else {
        command.args(&plan.args);
    }

    let child = command
        .current_dir(&plan.working_dir)
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(errors))
        .stdin(Stdio::null())
        .spawn()
        .map_err(|error| {
            Error::msg(format!(
                "cannot start {} ({command_len} characters of arguments): {error}",
                plan.program
            ))
        })?;

    Ok(child)
}

/// One line of a Java argument file. An argument with a space in it is quoted, and a
/// backslash or a quote inside a quoted argument is escaped, which is how java reads
/// an argument file back.
fn argfile_line(argument: &str) -> String {
    let needs_quotes = argument.is_empty()
        || argument
            .chars()
            .any(|c| c.is_whitespace() || c == '"' || c == '#' || c == '\\');
    if !needs_quotes {
        return argument.to_string();
    }
    let mut out = String::with_capacity(argument.len() + 2);
    out.push('"');
    for c in argument.chars() {
        if c == '\\' || c == '"' {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_uuid_matches_java() {
        // Java: UUID.nameUUIDFromBytes("OfflinePlayer:Notch".getBytes())
        assert_eq!(offline_uuid("Notch"), "b50ad385-829d-3141-a216-7e7d7539ba7f");
    }

    fn object(json: &str) -> serde_json::Map<String, serde_json::Value> {
        serde_json::from_str::<serde_json::Value>(json)
            .unwrap()
            .as_object()
            .unwrap()
            .clone()
    }

    #[test]
    fn an_argument_without_rules_is_passed() {
        assert!(argument_allowed(&object(r#"{"value":"-Xmx2048M"}"#)));
    }

    #[test]
    fn a_macos_only_argument_is_dropped_here() {
        // This is the shape Mojang uses for -XstartOnFirstThread. On a runner that is
        // not a Mac the JVM must never see it.
        let macos = object(r#"{"rules":[{"action":"allow","os":{"name":"osx"}}],"value":"-XstartOnFirstThread"}"#);
        assert_eq!(argument_allowed(&macos), cfg!(target_os = "macos"));
    }

    #[test]
    fn a_windows_argument_survives() {
        let windows = object(r#"{"rules":[{"action":"allow","os":{"name":"windows"}}],"value":"-XX:+UseG1GC"}"#);
        assert_eq!(argument_allowed(&windows), cfg!(windows));
    }
}
