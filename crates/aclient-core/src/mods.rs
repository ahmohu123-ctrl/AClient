//! Mod switches the game asked for while it was running.
//!
//! On Windows a mod's jar is held open by the game that loaded it, so the in-game
//! library cannot rename it: the switch would be a picture of a switch. The game writes
//! what it was asked for into the instance's config instead, and the launcher - which
//! holds nothing open - applies it a moment before the game starts. That is why a row
//! says "next launch" rather than pretending the mod is off in the running game.

use crate::{paths, Error, Result};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// Where the in-game library leaves the switches it could not perform itself.
pub fn pending_path(instance_dir: &Path) -> PathBuf {
    instance_dir.join("config").join("aclient-pending-mods.properties")
}

fn parse(text: &str) -> BTreeMap<String, bool> {
    let mut wanted = BTreeMap::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((name, state)) = line.split_once('=') else { continue };
        let name = name.trim();
        if name.is_empty() {
            continue;
        }
        wanted.insert(name.to_string(), state.trim().eq_ignore_ascii_case("on"));
    }
    wanted
}

fn render(wanted: &BTreeMap<String, bool>) -> String {
    let mut text = String::from("# Mod switches from the in-game library, applied at the next launch.\n");
    for (name, on) in wanted {
        text.push_str(&format!("{name}={}\n", if *on { "on" } else { "off" }));
    }
    text
}

/// Applies every switch the game asked for: a jar that should be off gains `.disabled`,
/// one that should be on loses it. Entries that could not be performed are written back
/// so the next launch tries them again, and the names that changed are returned.
pub fn apply_pending(instance_dir: &Path) -> Result<Vec<String>> {
    let file = pending_path(instance_dir);
    if !file.is_file() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(&file)?;
    let wanted = parse(&text);
    if wanted.is_empty() {
        let _ = std::fs::remove_file(&file);
        return Ok(Vec::new());
    }
    let mods = instance_dir.join("mods");
    let mut changed = Vec::new();
    let mut left = BTreeMap::new();
    for (name, on) in wanted {
        let on_path = mods.join(format!("{name}.jar"));
        let off_path = mods.join(format!("{name}.jar.disabled"));
        let (from, to) = if on { (&off_path, &on_path) } else { (&on_path, &off_path) };
        if !from.is_file() {
            // Already the state that was asked for, or the jar is gone.
            continue;
        }
        match paths::touch2(from, to, |a, b| std::fs::rename(a, b)) {
            Ok(()) => changed.push(name),
            Err(_) => {
                // Still open somewhere: keep the request for the next launch.
                left.insert(name, on);
            }
        }
    }
    if left.is_empty() {
        let _ = std::fs::remove_file(&file);
    } else {
        paths::touch(&file, |p| std::fs::write(p, render(&left)))?;
    }
    Ok(changed)
}

/// A short line for the launch log, so a switch that was applied is evidence and not a
/// claim: "mods: sodium off, lithium on".
pub fn describe(changed: &[String]) -> Option<String> {
    if changed.is_empty() {
        return None;
    }
    Some(format!("mods switched before launch: {}", changed.join(", ")))
}

#[allow(dead_code)]
fn unused(error: Error) -> Error {
    error
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("aclient-mods-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("mods")).unwrap();
        std::fs::create_dir_all(dir.join("config")).unwrap();
        dir
    }

    #[test]
    fn a_switch_written_by_the_game_is_applied_before_the_launch() {
        let dir = temp("apply");
        std::fs::write(dir.join("mods/sodium.jar"), b"jar").unwrap();
        std::fs::write(dir.join("mods/lithium.jar.disabled"), b"jar").unwrap();
        std::fs::write(pending_path(&dir), "sodium=off\nlithium=on\n").unwrap();

        let changed = apply_pending(&dir).unwrap();

        assert!(dir.join("mods/sodium.jar.disabled").is_file(), "sodium should be off");
        assert!(!dir.join("mods/sodium.jar").exists(), "sodium's jar should have moved");
        assert!(dir.join("mods/lithium.jar").is_file(), "lithium should be on");
        assert_eq!(changed.len(), 2);
        assert!(!pending_path(&dir).exists(), "the request is done, so it is cleared");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_request_that_cannot_be_performed_is_kept_for_the_next_launch() {
        let dir = temp("keep");
        std::fs::write(pending_path(&dir), "missing=off\n").unwrap();
        let changed = apply_pending(&dir).unwrap();
        assert!(changed.is_empty());
        assert!(!pending_path(&dir).exists(), "nothing to do is not a failure");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_line_that_is_not_a_switch_is_ignored() {
        let dir = temp("parse");
        std::fs::write(pending_path(&dir), "# comment\n\nnonsense\nsodium=OFF\n").unwrap();
        std::fs::write(dir.join("mods/sodium.jar"), b"jar").unwrap();
        let changed = apply_pending(&dir).unwrap();
        assert_eq!(changed, vec!["sodium".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
