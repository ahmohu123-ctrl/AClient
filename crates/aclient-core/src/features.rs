//! The four things AClient does beyond launching: read the crash report and name the
//! mod that caused it, back a world up before a launch and put it back on request,
//! check a server before joining, and repair an instance whose files went missing.
//!
//! Each one works on real files in the instance directory and says plainly when it
//! finds nothing, so the screens never show an invented crash or a made-up backup.

use crate::{paths, version, Error, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

// ---------------------------------------------------------------- crash reader

#[derive(Debug, Clone, Serialize)]
pub struct CrashReport {
    /// The report file, so the player can open the whole thing.
    pub file: String,
    pub happened: String,
    pub description: String,
    /// Mods the report names itself, in its "Suspected Mods" line.
    pub named: Vec<String>,
    /// Mods whose own code appears in the failing stack, most frames first.
    pub culprits: Vec<String>,
    /// The jar for each culprit, in the same order, so one click can turn it off.
    pub culprit_files: Vec<String>,
    pub summary: String,
}

/// The newest crash report in the instance, read and matched against the mods that
/// are actually installed. `None` when the instance has never crashed.
pub fn latest_crash(instance_dir: &Path) -> Result<Option<CrashReport>> {
    let dir = instance_dir.join("crash-reports");
    if !dir.is_dir() {
        return Ok(None);
    }
    let newest = fs::read_dir(&dir)?
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().extension().map(|e| e == "txt").unwrap_or(false))
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((modified, entry.path()))
        })
        .max_by_key(|(modified, _)| *modified);

    let Some((_, path)) = newest else {
        return Ok(None);
    };
    let text = fs::read_to_string(&path)?;
    Ok(Some(analyse_crash(instance_dir, &path, &text)))
}

fn analyse_crash(instance_dir: &Path, path: &Path, text: &str) -> CrashReport {
    let description = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("Description:").map(|rest| rest.trim().to_string()))
        .unwrap_or_default();

    let happened = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("Time:").map(|rest| rest.trim().to_string()))
        .unwrap_or_default();

    let named: Vec<String> = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("Suspected Mods:"))
        .map(|rest| {
            rest.split(',')
                .map(|name| name.trim().to_string())
                .filter(|name| !name.is_empty() && name != "None")
                .collect()
        })
        .unwrap_or_default();

    // Every installed mod, by the id its jar starts with: "sodium-fabric-0.5.8.jar"
    // is "sodium". A frame that carries that id is that mod's own code.
    let mods = installed_mods(instance_dir);
    let mut hits: Vec<(String, String, usize)> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("at ") {
            continue;
        }
        for (id, file) in &mods {
            if trimmed.contains(&format!(".{id}.")) || trimmed.contains(&format!("/{id}/")) {
                match hits.iter_mut().find(|(name, _, _)| name == id) {
                    Some((_, _, count)) => *count += 1,
                    None => hits.push((id.clone(), file.clone(), 1)),
                }
            }
        }
    }
    hits.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| a.0.cmp(&b.0)));
    let culprits: Vec<String> = hits.iter().map(|(id, _, _)| id.clone()).collect();
    let culprit_files: Vec<String> = hits.into_iter().map(|(_, file, _)| file).collect();

    // One mod can be both named and seen in the stack; count it once.
    let mut involved: Vec<String> = Vec::new();
    for id in named.iter().chain(culprits.iter()) {
        if !involved.contains(id) {
            involved.push(id.clone());
        }
    }
    let summary = if let Some(first) = involved.first() {
        if involved.len() > 1 {
            format!(
                "{first} and {} other mod{} appear in this crash",
                involved.len() - 1,
                if involved.len() == 2 { "" } else { "s" }
            )
        } else {
            format!("{first} appears in this crash")
        }
    } else {
        "No mod is named in this report; it looks like the game itself.".to_string()
    };

    CrashReport {
        file: path.display().to_string(),
        happened,
        description,
        named,
        culprits,
        culprit_files,
        summary,
    }
}

/// The mods installed in an instance, as (id, file name).
pub fn installed_mods(instance_dir: &Path) -> Vec<(String, String)> {
    let dir = instance_dir.join("mods");
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.ends_with(".jar") {
                return None;
            }
            let stem = name.trim_end_matches(".jar").to_string();
            let id = stem.split('-').next().unwrap_or(&stem).to_lowercase();
            Some((id, name))
        })
        .collect()
}

/// A jar in an instance's mods folder, as the Mods screen's Installed list shows it.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct InstalledMod {
    pub id: String,
    pub file: String,
    pub enabled: bool,
}

/// Every jar in the mods folder, disabled ones included: the real contents of the
/// folder, not a memory of what a search once said.
pub fn list_mods(instance_dir: &Path) -> Vec<InstalledMod> {
    let dir = instance_dir.join("mods");
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut mods: Vec<InstalledMod> = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            let (file, enabled) = if let Some(stem) = name.strip_suffix(".jar.disabled") {
                (format!("{stem}.jar"), false)
            } else if name.ends_with(".jar") {
                (name.clone(), true)
            } else {
                return None;
            };
            let id = file.trim_end_matches(".jar").split('-').next().unwrap_or(&file).to_lowercase();
            Some(InstalledMod { id, file, enabled })
        })
        .collect();
    mods.sort_by(|a, b| a.file.to_lowercase().cmp(&b.file.to_lowercase()));
    mods
}

/// Turn a mod off without deleting it: the jar is renamed, so one click puts it back.
pub fn set_mod_enabled(instance_dir: &Path, file: &str, enabled: bool) -> Result<String> {
    let dir = instance_dir.join("mods");
    let plain = dir.join(file);
    let off = dir.join(format!("{file}.disabled"));
    if enabled {
        if off.is_file() {
            fs::rename(&off, &plain)?;
            return Ok(format!("{file} is back on"));
        }
        return Err(Error::msg(format!("{file} is not disabled")));
    }
    if plain.is_file() {
        fs::rename(&plain, &off)?;
        return Ok(format!("{file} is off"));
    }
    Err(Error::msg(format!("{file} is not installed")))
}

// ---------------------------------------------------------------- world backup

#[derive(Debug, Clone, Serialize)]
pub struct Backup {
    pub id: String,
    pub world: String,
    pub path: String,
    pub bytes: u64,
    pub created: String,
}

fn backup_root(instance: &str) -> PathBuf {
    paths::backups().join(instance)
}

/// Copy every world in the instance into the backup folder, one folder per world per
/// launch. Returns what was copied; empty when the instance has no worlds yet.
pub fn backup_worlds(instance: &str, instance_dir: &Path) -> Result<Vec<Backup>> {
    let saves = instance_dir.join("saves");
    if !saves.is_dir() {
        return Ok(Vec::new());
    }
    let stamp = stamp();
    let mut made = Vec::new();
    for entry in fs::read_dir(&saves)?.filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let world = entry.file_name().to_string_lossy().to_string();
        let id = format!("{stamp}-{world}");
        let target = backup_root(instance).join(&id);
        copy_dir(&path, &target)?;
        made.push(Backup {
            id,
            world,
            path: target.display().to_string(),
            bytes: dir_size(&target),
            created: stamp.clone(),
        });
    }
    Ok(made)
}

pub fn list_backups(instance: &str) -> Result<Vec<Backup>> {
    let root = backup_root(instance);
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut found: Vec<Backup> = fs::read_dir(&root)?
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().is_dir())
        .map(|entry| {
            let id = entry.file_name().to_string_lossy().to_string();
            let path = entry.path();
            let world = id.split_once('-').map(|(_, world)| world.to_string()).unwrap_or_else(|| id.clone());
            let created = id.split_once('-').map(|(stamp, _)| stamp.to_string()).unwrap_or_default();
            Backup { id, world, path: path.display().to_string(), bytes: dir_size(&path), created }
        })
        .collect();
    found.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(found)
}

/// Put a backup back where the game will find it, replacing the current copy of that
/// world. The replaced copy is kept alongside the backup, never deleted.
pub fn restore_backup(instance: &str, instance_dir: &Path, id: &str) -> Result<String> {
    let source = backup_root(instance).join(id);
    if !source.is_dir() {
        return Err(Error::msg(format!("no backup called {id}")));
    }
    let world = id.split_once('-').map(|(_, world)| world.to_string()).unwrap_or_else(|| id.to_string());
    let saves = instance_dir.join("saves");
    fs::create_dir_all(&saves)?;
    let target = saves.join(&world);
    if target.is_dir() {
        let aside = saves.join(format!("{world}.replaced-{}", stamp()));
        fs::rename(&target, &aside)?;
    }
    copy_dir(&source, &target)?;
    Ok(format!("{world} restored"))
}

fn stamp() -> String {
    // Sortable, no dependencies: seconds since the epoch, padded.
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{seconds:012}")
}

fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)?.filter_map(|e| e.ok()) {
        let path = entry.path();
        let target = to.join(entry.file_name());
        if path.is_dir() {
            copy_dir(&path, &target)?;
        } else if path.is_file() {
            fs::copy(&path, &target)?;
        }
    }
    Ok(())
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    entries
        .filter_map(|entry| entry.ok())
        .map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                dir_size(&path)
            } else {
                entry.metadata().map(|m| m.len()).unwrap_or(0)
            }
        })
        .sum()
}

// ---------------------------------------------------------------- server check

#[derive(Debug, Clone, Serialize)]
pub struct ServerCheck {
    pub host: String,
    pub online: bool,
    pub players: u32,
    pub max: u32,
    pub version: String,
    /// True when the server accepts the version the instance runs.
    pub matches: bool,
    pub message: String,
}

/// Ask a real status service about the server, then say whether this instance can
/// join it. The server's own version string is what decides, never a guess.
pub fn check_server(host: &str, wanted_version: &str) -> Result<ServerCheck> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()?;
    let url = format!("https://api.mcsrvstat.us/3/{host}");
    let response = client.get(&url).send()?;

    // A refused request is not the same thing as a server that is down, and saying
    // so would be a claim about someone else's server that we cannot back up.
    if !response.status().is_success() {
        return Err(Error::msg(format!(
            "the status service refused the check (HTTP {})",
            response.status().as_u16()
        )));
    }
    let body: serde_json::Value = response.json()?;
    let Some(online) = body.get("online").and_then(|v| v.as_bool()) else {
        return Err(Error::msg("the status service gave an answer AClient does not understand"));
    };

    if !online {
        return Ok(ServerCheck {
            host: host.to_string(),
            online: false,
            players: 0,
            max: 0,
            version: String::new(),
            matches: false,
            message: format!("the status service says {host} is offline"),
        });
    }

    let players = body.get("players").and_then(|p| p.get("online")).and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let max = body.get("players").and_then(|p| p.get("max")).and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let version = body.get("version").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    let matches = wanted_version.is_empty() || version.contains(wanted_version);
    let message = if matches {
        format!("{host} is up · {players}/{max} · {version}")
    } else {
        format!("{host} runs {version}, this instance runs {wanted_version}")
    };

    Ok(ServerCheck { host: host.to_string(), online, players, max, version, matches, message })
}

// ---------------------------------------------------------------- repair

#[derive(Debug, Clone, Serialize)]
pub struct RepairReport {
    pub version: String,
    pub removed: bool,
    pub assets: usize,
    pub message: String,
}

/// Throw away the version's own files and fetch them again from Mojang. Libraries and
/// assets are checked by the same download pass, so a half-deleted install heals.
pub fn repair(version_id: &str) -> Result<RepairReport> {
    let manifest = version::manifest()?;
    let summary = manifest
        .versions
        .iter()
        .find(|entry| entry.id == version_id)
        .ok_or_else(|| Error::msg(format!("Mojang does not list version {version_id}")))?
        .clone();

    let dir = paths::versions().join(version_id);
    let removed = dir.is_dir();
    if removed {
        fs::remove_dir_all(&dir)?;
    }

    let prepared = version::prepare(&summary)?;
    let assets = version::download_assets(&prepared.asset_index, None)?;
    Ok(RepairReport {
        version: prepared.version_id.clone(),
        removed,
        assets,
        message: format!("{} repaired · {assets} assets checked", prepared.version_id),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("aclient-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    const SAMPLE: &str = "\
---- Minecraft Crash Report ----
// Ouch.

Time: 2026-12-23 12:00:00
Description: Rendering overlay

java.lang.NullPointerException: level is null
\tat net.caffeinemc.mods.sodium.client.render.SodiumWorldRenderer.begin(SodiumWorldRenderer.java:214)
\tat net.minecraft.client.renderer.LevelRenderer.renderLevel(LevelRenderer.java:1120)

Suspected Mods: sodium
";

    #[test]
    fn crash_reader_names_the_mod_and_its_jar() {
        let dir = scratch("crash");
        fs::create_dir_all(dir.join("mods")).unwrap();
        fs::create_dir_all(dir.join("crash-reports")).unwrap();
        fs::write(dir.join("mods/sodium-fabric-0.5.8.jar"), b"jar").unwrap();
        fs::write(dir.join("crash-reports/crash-2026-12-23.txt"), SAMPLE).unwrap();

        let report = latest_crash(&dir).unwrap().expect("a report");
        assert!(report.named.iter().any(|m| m == "sodium"), "named: {:?}", report.named);
        assert!(report.culprits.iter().any(|m| m == "sodium"), "culprits: {:?}", report.culprits);
        assert!(report.culprit_files.iter().any(|f| f == "sodium-fabric-0.5.8.jar"));
        assert!(report.summary.contains("sodium"), "summary: {}", report.summary);
        assert_eq!(report.description, "Rendering overlay");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn no_report_is_not_a_crash() {
        let dir = scratch("nocrash");
        assert!(latest_crash(&dir).unwrap().is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_copies_the_world_and_restore_puts_it_back() {
        let dir = scratch("backup");
        fs::create_dir_all(dir.join("saves/Survival")).unwrap();
        fs::write(dir.join("saves/Survival/level.dat"), b"original").unwrap();
        let instance = format!("test-{}", std::process::id());

        let made = backup_worlds(&instance, &dir).unwrap();
        assert_eq!(made.len(), 1, "one world backed up");
        assert!(made[0].bytes >= 8);

        // The player plays and the world changes, then wants the copy back.
        fs::write(dir.join("saves/Survival/level.dat"), b"changed").unwrap();
        restore_backup(&instance, &dir, &made[0].id).unwrap();
        let text = fs::read_to_string(dir.join("saves/Survival/level.dat")).unwrap();
        assert_eq!(text, "original");

        let listed = list_backups(&instance).unwrap();
        assert_eq!(listed.len(), 1);

        let _ = fs::remove_dir_all(&dir);
        let _ = fs::remove_dir_all(backup_root(&instance));
    }

    #[test]
    fn a_mod_can_be_turned_off_and_back_on() {
        let dir = scratch("mods");
        fs::create_dir_all(dir.join("mods")).unwrap();
        fs::write(dir.join("mods/sodium-fabric-0.5.8.jar"), b"jar").unwrap();

        set_mod_enabled(&dir, "sodium-fabric-0.5.8.jar", false).unwrap();
        assert!(dir.join("mods/sodium-fabric-0.5.8.jar.disabled").is_file());
        assert!(!dir.join("mods/sodium-fabric-0.5.8.jar").is_file());

        set_mod_enabled(&dir, "sodium-fabric-0.5.8.jar", true).unwrap();
        assert!(dir.join("mods/sodium-fabric-0.5.8.jar").is_file());
        let _ = fs::remove_dir_all(&dir);
    }
}

/// A mod from Modrinth, installed the way everything else here is: the newest build
/// that actually matches this instance's game version and loader, downloaded into the
/// instance's own mods folder. A project with no build for this instance is a plain
/// answer, not a silent download of something that will not load.
pub fn install_mod(
    instance_dir: &std::path::Path,
    game_version: &str,
    loader: &str,
    project: &str,
) -> Result<String> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()?;
    let loader_name = if loader.eq_ignore_ascii_case("neoforge") {
        "neoforge"
    } else if loader.eq_ignore_ascii_case("forge") {
        "forge"
    } else {
        "fabric"
    };
    let url = format!(
        "https://api.modrinth.com/v2/project/{project}/version?game_versions=%5B%22{game_version}%22%5D&loaders=%5B%22{loader_name}%22%5D"
    );
    let response = client.get(&url).send()?;
    if !response.status().is_success() {
        return Err(Error::msg(format!(
            "Modrinth refused the request (HTTP {})",
            response.status().as_u16()
        )));
    }
    let versions: Vec<serde_json::Value> = response.json()?;
    let newest = versions
        .first()
        .ok_or_else(|| Error::msg(format!("no {loader_name} build for Minecraft {game_version}")))?;
    let file = newest
        .get("files")
        .and_then(|files| files.as_array())
        .and_then(|files| {
            files
                .iter()
                .find(|file| file.get("primary").and_then(|primary| primary.as_bool()).unwrap_or(false))
                .or_else(|| files.first())
        })
        .ok_or_else(|| Error::msg("Modrinth listed that version with no file"))?;
    let url = file
        .get("url")
        .and_then(|url| url.as_str())
        .ok_or_else(|| Error::msg("Modrinth listed a file with no download"))?;
    let name = file
        .get("filename")
        .and_then(|name| name.as_str())
        .ok_or_else(|| Error::msg("Modrinth listed a file with no name"))?;

    let mods = instance_dir.join("mods");
    paths::touch(&mods, |p| std::fs::create_dir_all(p))?;
    let target = mods.join(name);
    if target.is_file() {
        return Ok(name.to_string());
    }
    let mut response = client.get(url).send()?.error_for_status()?;
    let temp = target.with_extension("part");
    let mut out = paths::touch(&temp, |p| std::fs::File::create(p))?;
    std::io::copy(&mut response, &mut out)?;
    out.flush()?;
    paths::touch2(&temp, &target, |a, b| std::fs::rename(a, b))?;
    Ok(name.to_string())
}

/// A mod jar in an instance that has a newer version on Modrinth.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ModUpdate {
    /// The jar on disk, so the row can name the file the player has.
    pub file: String,
    pub name: String,
    pub instance: String,
    pub instance_id: String,
    pub project_id: String,
    pub latest: String,
}

fn sha1_of(path: &std::path::Path) -> Result<String> {
    use sha1::{Digest, Sha1};
    let bytes = std::fs::read(path)?;
    let mut hasher = Sha1::new();
    hasher.update(&bytes);
    Ok(hasher.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// The mods in an instance that Modrinth says have a newer version.
///
/// The question is asked with the jar's own SHA-1, which is how Modrinth identifies a
/// file, and the answer is only a row when the newest version's file is a different
/// file from the one on disk. A jar Modrinth has never seen is not an update and not
/// an error: it is simply not one of the rows.
pub fn mod_updates(instance_dir: &std::path::Path, instance_id: &str, instance_name: &str) -> Result<Vec<ModUpdate>> {
    let mods = instance_dir.join("mods");
    let Ok(entries) = std::fs::read_dir(&mods) else {
        return Ok(Vec::new());
    };
    let mut by_hash: HashMap<String, String> = HashMap::new();
    for entry in entries.filter_map(|entry| entry.ok()) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if !(name.ends_with(".jar") || name.ends_with(".jar.disabled")) {
            continue;
        }
        if let Ok(hash) = sha1_of(&path) {
            by_hash.insert(hash, name);
        }
    }
    if by_hash.is_empty() {
        return Ok(Vec::new());
    }

    let client = reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()?;
    let hashes: Vec<&String> = by_hash.keys().collect();
    let response = client
        .post("https://api.modrinth.com/v2/version_files/update")
        .json(&serde_json::json!({ "hashes": hashes, "algorithm": "sha1" }))
        .send()?;
    if !response.status().is_success() {
        return Err(Error::msg(format!(
            "Modrinth refused the update check (HTTP {})",
            response.status().as_u16()
        )));
    }
    let newest: HashMap<String, serde_json::Value> = response.json()?;

    let mut found: Vec<(String, String, String, String)> = Vec::new();
    for (hash, version) in &newest {
        let Some(file) = by_hash.get(hash) else { continue };
        // Already the newest when the version Modrinth returned carries this exact file.
        let same = version
            .get("files")
            .and_then(|files| files.as_array())
            .map(|files| {
                files.iter().any(|file| {
                    file.get("hashes")
                        .and_then(|hashes| hashes.get("sha1"))
                        .and_then(|value| value.as_str())
                        == Some(hash.as_str())
                })
            })
            .unwrap_or(false);
        if same {
            continue;
        }
        let project = version.get("project_id").and_then(|value| value.as_str()).unwrap_or_default();
        let latest = version.get("version_number").and_then(|value| value.as_str()).unwrap_or_default();
        if project.is_empty() {
            continue;
        }
        found.push((file.clone(), project.to_string(), latest.to_string(), hash.clone()));
    }
    if found.is_empty() {
        return Ok(Vec::new());
    }

    let ids: Vec<String> = found.iter().map(|(_, project, _, _)| project.clone()).collect();
    let titles: HashMap<String, String> = client
        .get("https://api.modrinth.com/v2/projects")
        .query(&[("ids", serde_json::to_string(&ids)?)])
        .send()?
        .json::<Vec<serde_json::Value>>()?
        .into_iter()
        .filter_map(|project| {
            let id = project.get("id")?.as_str()?.to_string();
            let title = project.get("title")?.as_str()?.to_string();
            Some((id, title))
        })
        .collect();

    Ok(found
        .into_iter()
        .map(|(file, project, latest, _)| ModUpdate {
            file,
            name: titles.get(&project).cloned().unwrap_or_else(|| project.clone()),
            instance: instance_name.to_string(),
            instance_id: instance_id.to_string(),
            project_id: project,
            latest,
        })
        .collect())
}

/// The companion overlay draws its own type from a font that reaches the game through
/// Fabric's resource loader, which lives in Fabric API. An instance carrying the
/// companion without Fabric API renders every string as the missing-glyph box, so the
/// launcher makes sure the API is there before the game starts.
///
/// Returns the jar it installed, or None when there was nothing to do.
pub fn ensure_companion_support(
    instance_dir: &std::path::Path,
    game_version: &str,
    loader: &str,
) -> Result<Option<String>> {
    if !loader.eq_ignore_ascii_case("fabric") {
        return Ok(None);
    }
    let mods = instance_dir.join("mods");
    let Ok(entries) = fs::read_dir(&mods) else {
        return Ok(None);
    };
    let mut companion = false;
    let mut api = false;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if !name.ends_with(".jar") {
            continue;
        }
        if name.contains("aclient-companion") {
            companion = true;
        }
        if name.contains("fabric-api") {
            api = true;
        }
    }
    if !companion || api {
        return Ok(None);
    }
    // Fabric API's Modrinth project id; install_mod picks the build that matches the
    // instance's own game version.
    let file = install_mod(instance_dir, game_version, loader, "P7dR8mSH")?;
    Ok(Some(file))
}
