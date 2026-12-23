//! Mojang's own metadata: the version manifest, a version's JSON, and the files a
//! version needs - client jar, libraries, assets.
//!
//! Nothing is bundled: the launcher asks Mojang for the current truth every time,
//! which is also why it keeps working when a new version ships.

use crate::{paths, Error, Result};
use serde::Deserialize;
use std::io::Write;
use std::path::{Path, PathBuf};

const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const RESOURCES_URL: &str = "https://resources.download.minecraft.net";

#[derive(Debug, Clone, Deserialize)]
pub struct VersionSummary {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub url: String,
    #[serde(rename = "releaseTime")]
    pub release_time: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Manifest {
    pub latest: Latest,
    pub versions: Vec<VersionSummary>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Latest {
    pub release: String,
    pub snapshot: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct VersionJson {
    pub id: String,
    #[serde(rename = "mainClass")]
    pub main_class: String,
    #[serde(default)]
    pub arguments: Option<Arguments>,
    #[serde(rename = "minecraftArguments", default)]
    pub minecraft_arguments: Option<String>,
    #[serde(default)]
    pub libraries: Vec<Library>,
    #[serde(rename = "assetIndex", default)]
    pub asset_index: Option<AssetIndex>,
    #[serde(rename = "assets", default)]
    pub assets: Option<String>,
    #[serde(rename = "javaVersion", default)]
    pub java_version: Option<JavaVersion>,
    #[serde(default)]
    pub downloads: Option<Downloads>,
    #[serde(rename = "inheritsFrom", default)]
    pub inherits_from: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Arguments {
    #[serde(default)]
    pub game: Vec<serde_json::Value>,
    #[serde(default)]
    pub jvm: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct JavaVersion {
    pub component: String,
    #[serde(rename = "majorVersion")]
    pub major_version: u32,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct Downloads {
    #[serde(default)]
    pub client: Option<Artifact>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Artifact {
    pub url: String,
    #[serde(default)]
    pub sha1: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AssetIndex {
    pub id: String,
    pub url: String,
    #[serde(default)]
    pub sha1: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Library {
    pub name: String,
    #[serde(default)]
    pub downloads: Option<LibraryDownloads>,
    #[serde(default)]
    pub natives: Option<std::collections::HashMap<String, String>>,
    #[serde(default)]
    pub rules: Vec<Rule>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct LibraryDownloads {
    #[serde(default)]
    pub artifact: Option<Artifact>,
    #[serde(default)]
    pub classifiers: Option<std::collections::HashMap<String, Artifact>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Rule {
    pub action: String,
    #[serde(default)]
    pub os: Option<RuleOs>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RuleOs {
    #[serde(default)]
    pub name: Option<String>,
    /// "x86" for a 32-bit machine, "arm64" for Apple silicon. A rule that names an
    /// architecture must not apply to a machine with another one.
    #[serde(default)]
    pub arch: Option<String>,
}

impl Rule {
    fn applies(&self) -> bool {
        let current = if cfg!(windows) {
            "windows"
        } else if cfg!(target_os = "macos") {
            "osx"
        } else {
            "linux"
        };
        let current_arch = if cfg!(target_arch = "x86") {
            "x86"
        } else if cfg!(target_arch = "aarch64") {
            "arm64"
        } else {
            "x86_64"
        };
        match &self.os {
            Some(os) => {
                let os_matches = os.name.as_deref().map(|name| name == current).unwrap_or(true);
                let arch_matches = os.arch.as_deref().map(|arch| arch == current_arch).unwrap_or(true);
                os_matches && arch_matches
            }
            None => true,
        }
    }
}

/// A library is allowed when its rules say so: no rules means always, otherwise
/// the last matching rule wins.
/// Whether this machine is allowed by a set of Mojang rules. Used for libraries and
/// for arguments alike: both gate entries on the operating system.
pub fn allowed(rules: &[Rule]) -> bool {
    if rules.is_empty() {
        return true;
    }
    rules
        .iter()
        .filter(|rule| rule.os.is_none() || rule.applies())
        .last()
        .map(|rule| rule.action == "allow")
        .unwrap_or(false)
}

fn http() -> Result<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()
        .map_err(Error::from)
}

pub fn manifest() -> Result<Manifest> {
    let client = http()?;
    Ok(client.get(MANIFEST_URL).send()?.error_for_status()?.json()?)
}

pub fn version_json(url: &str) -> Result<VersionJson> {
    let client = http()?;
    Ok(client.get(url).send()?.error_for_status()?.json()?)
}

fn download(client: &reqwest::blocking::Client, url: &str, target: &Path) -> Result<()> {
    if target.is_file() {
        return Ok(());
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut response = client.get(url).send()?.error_for_status()?;
    let temp = target.with_extension("part");
    let mut file = std::fs::File::create(&temp)?;
    std::io::copy(&mut response, &mut file)?;
    file.flush()?;
    std::fs::rename(&temp, target)?;
    Ok(())
}

fn library_path(name: &str) -> Result<PathBuf> {
    // group:artifact:version[:classifier]
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return Err(Error::msg(format!("unexpected library name {name}")));
    }
    let group = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    // A classifier is part of the file name, and getting that wrong leaves a jar the
    // game never finds.
    let file = match parts.get(3) {
        Some(classifier) => format!("{artifact}-{version}-{classifier}.jar"),
        None => format!("{artifact}-{version}.jar"),
    };
    Ok(paths::libraries().join(group).join(artifact).join(version).join(file))
}

#[derive(Debug, Clone, Deserialize)]
struct FabricProfile {
    #[serde(rename = "mainClass")]
    main_class: String,
    #[serde(default)]
    libraries: Vec<FabricLibrary>,
    /// The profile carries its own arguments; `-DFabricMcEmu` in there is how the
    /// loader is told which class to hand the game to.
    #[serde(default)]
    arguments: Option<Arguments>,
}

#[derive(Debug, Clone, Deserialize)]
struct FabricLibrary {
    name: String,
    url: Option<String>,
}

const FABRIC_META: &str = "https://meta.fabricmc.net/v2";

/// The newest stable Fabric loader, from Fabric's own metadata.
pub fn fabric_loader_version() -> Result<String> {
    let client = http()?;
    let list: serde_json::Value = client
        .get(format!("{FABRIC_META}/versions/loader"))
        .send()?
        .error_for_status()?
        .json()?;
    // This list puts the version straight on each entry. The game-scoped endpoint
    // nests it under "loader", so both shapes are accepted rather than trusting one.
    list.as_array()
        .and_then(|entries| entries.first())
        .and_then(|entry| {
            entry
                .get("version")
                .and_then(|version| version.as_str())
                .or_else(|| {
                    entry
                        .get("loader")
                        .and_then(|loader| loader.get("version"))
                        .and_then(|version| version.as_str())
                })
        })
        .map(str::to_string)
        .ok_or_else(|| Error::msg("Fabric did not list a loader version"))
}

fn maven_path(name: &str) -> Result<String> {
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return Err(Error::msg(format!("unexpected library name {name}")));
    }
    let group = parts[0].replace('.', "/");
    let (artifact, version) = (parts[1], parts[2]);
    Ok(format!("{group}/{artifact}/{version}/{artifact}-{version}.jar"))
}

/// Everything a version needs to run, downloaded and ready.
pub struct Prepared {
    pub version_id: String,
    pub client_jar: PathBuf,
    pub classpath: Vec<PathBuf>,
    pub assets_dir: PathBuf,
    pub asset_index: String,
    pub java_major: u32,
    pub version: VersionJson,
    /// "fabric 0.16.9" once a loader is laid on top of the vanilla version.
    pub loader: Option<String>,
}

pub fn prepare(summary: &VersionSummary) -> Result<Prepared> {
    paths::ensure()?;
    let client = http()?;
    let version = version_json(&summary.url)?;

    let client_jar = paths::versions()
        .join(&version.id)
        .join(format!("{}.jar", version.id));
    let client_download = version
        .downloads
        .as_ref()
        .and_then(|downloads| downloads.client.clone())
        .ok_or_else(|| Error::msg("this version has no client download"))?;
    download(&client, &client_download.url, &client_jar)?;

    let natives_dir = paths::versions().join(&version.id).join("natives");
    let mut classpath = Vec::new();
    for library in version.libraries.iter().filter(|library| allowed(&library.rules)) {
        let Some(downloads) = &library.downloads else { continue };

        if let Some(artifact) = &downloads.artifact {
            let target = library_path(&library.name)?;
            download(&client, &artifact.url, &target)?;
            // From 1.19 on, the native libraries are not a separate "natives" map: each
            // one is its own library with a natives-<os> classifier. They are unpacked
            // where the library path looks, and also kept on the class path, because
            // newer versions bootstrap their natives from there themselves.
            if library.name.split(':').nth(3).is_some_and(|classifier| classifier.starts_with("natives")) {
                extract_natives(&target, &natives_dir)?;
            }
            classpath.push(target);
        }

        // Native libraries are shipped as classifiers and unpacked into the version
        // folder, which is what the game expects on its library path.
        if let Some(natives) = &library.natives {
            let classifier = if cfg!(windows) {
                natives.get("windows")
            } else if cfg!(target_os = "macos") {
                natives.get("osx")
            } else {
                natives.get("linux")
            };
            if let (Some(classifier), Some(classifiers)) = (classifier, &downloads.classifiers) {
                let key = classifier.replace("${arch}", if cfg!(target_pointer_width = "64") { "64" } else { "32" });
                if let Some(artifact) = classifiers.get(&key) {
                    let target = library_path(&format!("{}:{}", library.name, key))?;
                    download(&client, &artifact.url, &target)?;
                    extract_natives(&target, &natives_dir)?;
                }
            }
        }
    }

    mirror_natives(&natives_dir)?;

    let asset_index = version
        .asset_index
        .as_ref()
        .ok_or_else(|| Error::msg("this version has no asset index"))?;
    let index_path = paths::assets().join("indexes").join(format!("{}.json", asset_index.id));
    download(&client, &asset_index.url, &index_path)?;

    let java_major = version
        .java_version
        .as_ref()
        .map(|java| java.major_version)
        .unwrap_or(8);

    Ok(Prepared {
        version_id: version.id.clone(),
        client_jar,
        classpath,
        assets_dir: paths::assets(),
        asset_index: asset_index.id.clone(),
        java_major,
        version,
        loader: None,
    })
}

/// The same preparation, with the instance's loader laid on top. Fabric's own
/// profile supplies the main class and its libraries, which are downloaded from
/// Fabric's maven next to Mojang's.
pub fn prepare_loaded(summary: &VersionSummary, loader: &str) -> Result<Prepared> {
    let mut prepared = prepare(summary)?;
    if loader.eq_ignore_ascii_case("fabric") {
        let client = http()?;
        let loader_version = fabric_loader_version()?;
        let url = format!(
            "{FABRIC_META}/versions/loader/{}/{}/profile/json",
            prepared.version_id, loader_version
        );
        let profile: FabricProfile = client.get(&url).send()?.error_for_status()?.json()?;
        let mut loader_classpath = Vec::new();
        for library in &profile.libraries {
            let target = library_path(&library.name)?;
            let base = library
                .url
                .clone()
                .unwrap_or_else(|| "https://maven.fabricmc.net/".to_string());
            let relative = maven_path(&library.name)?;
            download(&client, &format!("{base}{relative}"), &target)?;
            loader_classpath.push(target);
        }
        // The loader's own libraries lead the class path, the order its profile lists
        // them in, so its classes win over anything Mojang ships with the same name.
        loader_classpath.append(&mut prepared.classpath);
        prepared.classpath = loader_classpath;
        prepared.version.main_class = profile.main_class;
        if let Some(arguments) = profile.arguments {
            let mut merged = prepared.version.arguments.take().unwrap_or_default();
            merged.jvm.extend(arguments.jvm);
            merged.game.extend(arguments.game);
            prepared.version.arguments = Some(merged);
        }
        prepared.loader = Some(format!("fabric {loader_version}"));
    }
    Ok(prepared)
}

/// From 26.x on, a version's arguments point java.library.path at `<natives>/java`
/// while older versions point it at `<natives>` itself. The same files answer both,
/// so they are unpacked once and mirrored into the subfolder.
fn mirror_natives(natives_dir: &Path) -> Result<()> {
    let java_dir = natives_dir.join("java");
    if !natives_dir.is_dir() {
        return Ok(());
    }
    std::fs::create_dir_all(&java_dir)?;
    for entry in std::fs::read_dir(natives_dir)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() {
            continue;
        }
        let target = java_dir.join(entry.file_name());
        if target.is_file() {
            continue;
        }
        std::fs::copy(entry.path(), &target)?;
    }
    Ok(())
}

fn extract_natives(archive: &Path, target: &Path) -> Result<()> {
    std::fs::create_dir_all(target)?;
    let file = std::fs::File::open(archive)?;
    let mut zip = zip::ZipArchive::new(file)?;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index)?;
        let Some(name) = entry.enclosed_name() else { continue };
        if entry.is_dir() {
            continue;
        }
        let destination = target.join(name.file_name().unwrap_or_default());
        let mut out = std::fs::File::create(destination)?;
        std::io::copy(&mut entry, &mut out)?;
    }
    Ok(())
}

/// The asset objects themselves. Called on first launch of a version and then
/// cached; a hash already on disk is not downloaded again.
pub fn download_assets(asset_index_id: &str) -> Result<usize> {
    let client = http()?;
    let index_path = paths::assets().join("indexes").join(format!("{asset_index_id}.json"));
    let index: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&index_path)?)?;
    let objects = index
        .get("objects")
        .and_then(|value| value.as_object())
        .ok_or_else(|| Error::msg("asset index has no objects"))?;

    let mut downloaded = 0;
    for object in objects.values() {
        let Some(hash) = object.get("hash").and_then(|value| value.as_str()) else { continue };
        let prefix = &hash[0..2];
        let target = paths::assets().join("objects").join(prefix).join(hash);
        if target.is_file() {
            continue;
        }
        download(&client, &format!("{RESOURCES_URL}/{prefix}/{hash}"), &target)?;
        downloaded += 1;
    }
    Ok(downloaded)
}
