//! What a Forge-family installer would do, done by the launcher.
//!
//! NeoForge and Forge ship an installer jar whose `install_profile.json` lists a few
//! small programs to run: they patch the vanilla client jar into the one the loader
//! expects. Running those programs is the whole install - nothing here guesses, it
//! follows the profile the installer carries.

use crate::java::JavaRuntime;
use crate::version::{self, Prepared};
use crate::{paths, Error, Result};
use serde::Deserialize;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Deserialize, Default)]
pub struct InstallProfile {
    /// Each key names a value the processors use, per side. NeoForge gives "client"
    /// and "server"; a side we are not installing is simply not read.
    #[serde(default)]
    pub data: HashMap<String, HashMap<String, String>>,
    #[serde(default)]
    pub processors: Vec<Processor>,
    /// The libraries the installer itself needs. This list is the one that carries the
    /// loader's own jar - NeoForge's classes are in neoforge-<version>-universal.jar,
    /// which the version profile does not mention at all.
    #[serde(default)]
    pub libraries: Vec<ProfileLibrary>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct ProfileLibrary {
    pub name: String,
    #[serde(default)]
    pub downloads: Option<LibraryDownloads>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct LibraryDownloads {
    #[serde(default)]
    pub artifact: Option<LibraryArtifact>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct LibraryArtifact {
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub url: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Processor {
    #[serde(default)]
    pub sides: Vec<String>,
    pub jar: String,
    #[serde(default)]
    pub classpath: Vec<String>,
    #[serde(default)]
    pub args: Vec<String>,
}

/// Everything needed to run a loader's install: its installer jar, the maven it came
/// from, and the profile inside it.
#[derive(Debug, Clone)]
pub struct Installer {
    pub jar: PathBuf,
    pub maven: String,
    pub profile: InstallProfile,
}

pub fn read_profile(jar: &Path) -> Result<InstallProfile> {
    let file = std::fs::File::open(jar)?;
    let mut zip = zip::ZipArchive::new(file)?;
    let mut entry = zip
        .by_name("install_profile.json")
        .map_err(|_| Error::msg("this installer carries no install profile"))?;
    let mut text = String::new();
    entry.read_to_string(&mut text)?;
    Ok(serde_json::from_str(&text)?)
}

/// A text file the installer carries, such as the argument list it writes for the
/// loader's own launch. Read straight out of the jar, so nothing has to be unpacked
/// first and nothing is guessed from the file name.
pub fn installer_text(jar: &Path, name: &str) -> Result<String> {
    let file = std::fs::File::open(jar)?;
    let mut zip = zip::ZipArchive::new(file)?;
    let mut entry = zip
        .by_name(name)
        .map_err(|_| Error::msg(format!("this installer carries no {name}")))?;
    let mut text = String::new();
    entry.read_to_string(&mut text)?;
    Ok(text)
}

/// The class path NeoForge's own launch file names, one jar per entry, with the
/// relative `libraries/...` paths resolved against this machine's libraries folder.
pub fn loader_classpath(jar: &Path, libraries: &Path) -> Result<Vec<PathBuf>> {
    let name = if cfg!(windows) { "data/win_args.txt" } else { "data/unix_args.txt" };
    let text = installer_text(jar, name)?;
    let separator = if cfg!(windows) { ';' } else { ':' };
    let mut entries = Vec::new();
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        if line.trim() != "-classpath" {
            continue;
        }
        let Some(next) = lines.next() else { break };
        for entry in next.split(separator) {
            let entry = entry.trim();
            if entry.is_empty() {
                continue;
            }
            let path = Path::new(entry);
            entries.push(if path.is_absolute() { path.to_path_buf() } else { libraries.join(path) });
        }
        break;
    }
    if entries.is_empty() {
        return Err(Error::msg("this loader's launch file names no class path"));
    }
    Ok(entries)
}

/// Run the profile's client processors, in the order it lists them.
pub fn run(installer: &Installer, prepared: &mut Prepared, runtime: &JavaRuntime) -> Result<()> {
    let client = version::http()?;
    let temp = paths::root().join("installer-temp");
    paths::touch(&temp, |p| std::fs::create_dir_all(p))?;

    let mut data: HashMap<String, String> = HashMap::new();
    for (key, sides) in &installer.profile.data {
        let Some(raw) = sides.get("client") else { continue };
        let value = resolve_value(raw, installer, &temp)?;
        data.insert(key.clone(), value);
    }

    for processor in &installer.profile.processors {
        // A processor that names sides only runs for those; one that names none runs
        // for every install.
        if !processor.sides.is_empty() && !processor.sides.iter().any(|side| side == "client") {
            continue;
        }

        let mut classpath: Vec<PathBuf> = Vec::new();
        for coordinate in &processor.classpath {
            let target = version::library_path(coordinate)?;
            let relative = version::maven_path(coordinate)?;
            version::download(&client, &version::maven_url(&installer.maven, &relative), &target)?;
            if !classpath.contains(&target) {
                classpath.push(target);
            }
        }
        // The program to start is the processor's own jar, which is not always listed
        // in its class path.
        let jar = version::library_path(&processor.jar)?;
        let relative = version::maven_path(&processor.jar)?;
        version::download(&client, &version::maven_url(&installer.maven, &relative), &jar)?;
        if !classpath.contains(&jar) {
            classpath.push(jar.clone());
        }

        let main_class = main_class(&jar)?;
        let joined = classpath
            .iter()
            .map(|path| path.to_string_lossy().to_string())
            .collect::<Vec<_>>()
            .join(if cfg!(windows) { ";" } else { ":" });

        let mut args = Vec::new();
        for arg in &processor.args {
            args.push(substitute(arg, installer, prepared, &data));
        }
        // The profile asks the jar patcher not to write a mod manifest. That manifest is
        // where "Minecraft-Dists" lives, and without it the loader refuses the jar with
        // "NeoForge dev environment Minecraft jar does not have a Minecraft-Dists
        // attribute" - it thinks the install is a developer's working copy. So the
        // patcher writes its manifest, which is the whole point of the patch step.
        if args.iter().any(|arg| arg == "PROCESS_MINECRAFT_JAR") {
            args.retain(|arg| arg != "--no-mod-manifest");
        }

        let output = Command::new(&runtime.path)
            .arg("-cp")
            .arg(&joined)
            .arg(&main_class)
            .args(&args)
            .output()
            .map_err(|error| {
                // Windows says "the filename or extension is too long" when the command
                // line is over its limit, with nothing to say which step it was, so the
                // step and the size of its class path are named here.
                Error::msg(format!(
                    "cannot start the loader's {main_class} step ({classpath_len} class path entries, {classpath_chars} characters): {error}",
                    classpath_len = classpath.len(),
                    classpath_chars = joined.len()
                ))
            })?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stdout = String::from_utf8_lossy(&output.stdout);
            let tail: String = format!("{stdout}\n{stderr}")
                .lines()
                .filter(|line| !line.trim().is_empty())
                .rev()
                .take(4)
                .collect::<Vec<_>>()
                .join(" | ");
            return Err(Error::msg(format!("the loader installer step failed: {tail}")));
        }
    }

    // The loader's own jar: the version profile lists the loader's *dependencies* but
    // not the loader itself, so without this FML finds the patched client and then
    // reports that the patched Minecraft jar is missing, which is not what happened.
    for library in &installer.profile.libraries {
        let Some(artifact) = library
            .downloads
            .as_ref()
            .and_then(|downloads| downloads.artifact.as_ref())
        else {
            continue;
        };
        if artifact.path.is_empty() || artifact.url.is_empty() {
            continue;
        }
        let target = paths::libraries().join(&artifact.path);
        version::download(&client, &artifact.url, &target)?;
        if library.name.ends_with(":universal") && !prepared.classpath.contains(&target) {
            prepared.classpath.insert(0, target);
        }
    }

    // NeoForge's loader looks for the patched client under the MCP version's name. If
    // the installer step wrote it under the patched coordinate instead, put it where
    // the loader looks, and say so plainly if neither exists rather than letting the
    // loader report a vague "installation is corrupted".
    if let Some(mcp) = data.get("MCP_VERSION") {
        let wanted = paths::libraries()
            .join("net").join("minecraft").join("client").join(mcp)
            .join(format!("client-{mcp}-srg.jar"));
        if !wanted.is_file() {
            if let Some(patched) = data.get("PATCHED").map(PathBuf::from) {
                if patched.is_file() {
                    if let Some(parent) = wanted.parent() {
                        paths::touch(parent, |p| std::fs::create_dir_all(p))?;
                    }
                    paths::touch2(&patched, &wanted, |a, b| std::fs::copy(a, b))?;
                }
            }
            if !wanted.is_file() {
                return Err(Error::msg(format!(
                    "the loader install did not produce {}",
                    wanted.display()
                )));
            }
            // The loader runs the patched client, not the vanilla one: the patched jar
            // takes the vanilla jar's place on the class path.
            prepared.classpath.push(wanted);
        }
    }

    Ok(())
}

fn resolve_value(raw: &str, installer: &Installer, temp: &Path) -> Result<String> {
    let trimmed = raw.trim();
    // [group:artifact:version] names an artifact by its place in the libraries folder.
    // It is not fetched: some of these are the processor's own output, and asking the
    // maven for one that does not exist yet is how this step failed before.
    if let Some(inner) = trimmed.strip_prefix('[').and_then(|rest| rest.strip_suffix(']')) {
        let target = version::library_path(inner)?;
        if let Some(parent) = target.parent() {
            paths::touch(parent, |p| std::fs::create_dir_all(p))?;
        }
        return Ok(target.to_string_lossy().to_string());
    }
    // 'literal' is a value used as written.
    if let Some(inner) = trimmed.strip_prefix('\'').and_then(|rest| rest.strip_suffix('\'')) {
        return Ok(inner.to_string());
    }
    // /data/... is a file inside the installer jar, unpacked beside the install.
    if let Some(inner) = trimmed.strip_prefix('/') {
        let target = temp.join(inner.replace('/', "_"));
        let file = std::fs::File::open(&installer.jar)?;
        let mut zip = zip::ZipArchive::new(file)?;
        let mut entry = zip
            .by_name(inner)
            .map_err(|_| Error::msg(format!("the installer has no {inner}")))?;
        let mut out = paths::touch(&target, |p| std::fs::File::create(p))?;
        std::io::copy(&mut entry, &mut out)?;
        return Ok(target.to_string_lossy().to_string());
    }
    Ok(trimmed.to_string())
}

fn substitute(arg: &str, installer: &Installer, prepared: &Prepared, data: &HashMap<String, String>) -> String {
    let mut value = arg
        .replace("{INSTALLER}", &installer.jar.to_string_lossy())
        .replace("{ROOT}", &paths::root().to_string_lossy())
        .replace("{SIDE}", "client")
        .replace("{MINECRAFT_JAR}", &prepared.client_jar.to_string_lossy())
        .replace("{MINECRAFT_VERSION}", &prepared.version_id)
        .replace("{LIBRARY_DIR}", &paths::libraries().to_string_lossy());
    for (key, replacement) in data {
        value = value.replace(&format!("{{{key}}}"), replacement);
    }
    value
}

/// The class to start, read from the jar's own manifest rather than assumed.
fn main_class(jar: &Path) -> Result<String> {
    let file = std::fs::File::open(jar)?;
    let mut zip = zip::ZipArchive::new(file)?;
    let mut entry = zip
        .by_name("META-INF/MANIFEST.MF")
        .map_err(|_| Error::msg(format!("{} has no manifest", jar.display())))?;
    let mut text = String::new();
    entry.read_to_string(&mut text)?;
    text.lines()
        .find_map(|line| line.strip_prefix("Main-Class: ").map(|value| value.trim().to_string()))
        .ok_or_else(|| Error::msg(format!("{} names no main class", jar.display())))
}
