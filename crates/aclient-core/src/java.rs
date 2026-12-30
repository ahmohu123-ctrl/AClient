//! Finding and reading the Java runtimes on the machine.
//!
//! AClient looks first, and only downloads a runtime when the version a Minecraft
//! version needs is missing. The player never installs Java by hand.

use crate::{paths, Error, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JavaRuntime {
    pub path: String,
    /// Major version: 8, 17, 21 ...
    pub major: u32,
    /// The full version string the runtime reports.
    pub version: String,
    /// "system" or "downloaded"
    pub source: String,
}

/// Candidate executables: the managed runtimes first, then the usual install
/// locations per platform, then whatever `java` is on PATH.
fn candidates() -> Vec<PathBuf> {
    let mut found = Vec::new();

    if let Ok(entries) = std::fs::read_dir(paths::java()) {
        for entry in entries.flatten() {
            let dir = entry.path();
            for name in ["bin/java", "bin/java.exe"] {
                let candidate = dir.join(name);
                if candidate.is_file() {
                    found.push(candidate);
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        for root in [
            r"C:\Program Files\Java",
            r"C:\Program Files\Eclipse Adoptium",
            r"C:\Program Files\Microsoft",
            r"C:\Program Files (x86)\Java",
        ] {
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    let candidate = entry.path().join("bin").join("java.exe");
                    if candidate.is_file() {
                        found.push(candidate);
                    }
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        for root in ["/Library/Java/JavaVirtualMachines", "/System/Volumes/Data/Library/Java/JavaVirtualMachines"] {
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    let candidate = entry.path().join("Contents/Home/bin/java");
                    if candidate.is_file() {
                        found.push(candidate);
                    }
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        for root in ["/usr/lib/jvm", "/usr/java"] {
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    let candidate = entry.path().join("bin/java");
                    if candidate.is_file() {
                        found.push(candidate);
                    }
                }
            }
        }
    }

    if let Some(from_path) = which_java() {
        found.push(from_path);
    }

    found
}

fn which_java() -> Option<PathBuf> {
    let name = if cfg!(windows) { "java.exe" } else { "java" };
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

/// Ask the runtime itself what it is, rather than trusting a folder name.
pub fn read_runtime(path: &PathBuf) -> Option<JavaRuntime> {
    let output = Command::new(path)
        .arg("-XshowSettings:properties")
        .arg("-version")
        .output()
        .ok()?;
    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );

    let version = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("java.version = ").map(str::to_string))
        .or_else(|| {
            text.lines()
                .find(|line| line.contains("version \""))
                .and_then(|line| line.split('"').nth(1).map(str::to_string))
        })?;

    Some(JavaRuntime {
        path: path.to_string_lossy().to_string(),
        major: major_of(&version),
        version,
        source: "system".to_string(),
    })
}

pub fn major_of(version: &str) -> u32 {
    // "1.8.0_402" -> 8, "17.0.9" -> 17, "21" -> 21
    let mut parts = version.split(['.', '_', '-']);
    let first = parts.next().unwrap_or("");
    if first == "1" {
        parts.next().and_then(|p| p.parse().ok()).unwrap_or(8)
    } else {
        first.parse().unwrap_or(0)
    }
}

pub fn find_all() -> Vec<JavaRuntime> {
    // Every runtime is asked what it is by starting it, and starting a JVM takes about a
    // second. Asked one after another, four runtimes cost four seconds before the
    // launcher can say anything - measured at 5.4 seconds on a cold machine. They are
    // asked at the same time now, so the whole scan costs one start instead of four.
    let handles: Vec<_> = candidates()
        .into_iter()
        .map(|path| std::thread::spawn(move || read_runtime(&path)))
        .collect();
    let mut runtimes: Vec<JavaRuntime> = handles
        .into_iter()
        .filter_map(|handle| handle.join().ok().flatten())
        .collect();

    runtimes.sort_by_key(|runtime| runtime.major);
    runtimes.dedup_by(|a, b| a.path == b.path);
    runtimes
}

/// The runtime a version needs, or the closest newer one that exists.
pub fn find_for(major: u32) -> Result<JavaRuntime> {
    let runtimes = find_all();
    if let Some(exact) = runtimes.iter().find(|runtime| runtime.major == major) {
        return Ok(exact.clone());
    }
    if let Some(newer) = runtimes.iter().filter(|runtime| runtime.major >= major).min_by_key(|runtime| runtime.major) {
        return Ok(newer.clone());
    }
    Err(Error::msg(format!("No Java {major} runtime on this machine")))
}

/// The runtime a version needs: the one on the machine if it fits, otherwise one
/// downloaded from Adoptium and kept inside AClient's own folder, so the player
/// never installs Java by hand.
pub fn ensure_for(major: u32, mut report: Option<crate::Report>) -> Result<JavaRuntime> {
    if let Ok(runtime) = find_for(major) {
        if let Some(report) = report.as_deref_mut() {
            report(crate::Progress {
                stage: "java".to_string(),
                done: 1,
                total: 1,
                label: format!("Java {major} · already on this machine"),
            });
        }
        return Ok(runtime);
    }
    if let Some(report) = report.as_deref_mut() {
        report(crate::Progress {
            stage: "java".to_string(),
            done: 0,
            total: 1,
            label: format!("Java {major} · downloading"),
        });
    }
    let runtime = download(major)?;
    if let Some(report) = report.as_deref_mut() {
        report(crate::Progress {
            stage: "java".to_string(),
            done: 1,
            total: 1,
            label: format!("Java {major} · ready"),
        });
    }
    Ok(runtime)
}

fn adoptium_url(major: u32) -> String {
    let (os, arch) = if cfg!(target_os = "windows") {
        ("windows", "x64")
    } else if cfg!(target_os = "macos") {
        ("mac", if cfg!(target_arch = "aarch64") { "aarch64" } else { "x64" })
    } else {
        ("linux", if cfg!(target_arch = "aarch64") { "aarch64" } else { "x64" })
    };
    format!(
        "https://api.adoptium.net/v3/assets/latest/{major}/hotspot?architecture={arch}&image_type=jdk&os={os}&vendor=eclipse"
    )
}

/// Fetch the JRE/JDK for this major from Adoptium, unpack it under AClient's own
/// java folder, and prove it runs before reporting it.
fn download(major: u32) -> Result<JavaRuntime> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()?;
    let assets: serde_json::Value = client.get(adoptium_url(major)).send()?.json()?;
    let package = assets
        .get(0)
        .and_then(|entry| entry.get("binary"))
        .and_then(|binary| binary.get("package"))
        .ok_or_else(|| Error::msg(format!("Adoptium has no Java {major} for this platform")))?;
    let link = package
        .get("link")
        .and_then(|value| value.as_str())
        .ok_or_else(|| Error::msg("Adoptium did not give a download link"))?;

    paths::touch(&paths::java(), |p| std::fs::create_dir_all(p))?;
    let archive_path = paths::java().join(format!("java-{major}.zip"));
    let bytes = client.get(link).send()?.bytes()?;
    paths::touch(&archive_path, |p| std::fs::write(p, &bytes))?;

    let unpacked = paths::java().join(format!("unpacked-{major}"));
    let _ = std::fs::remove_dir_all(&unpacked);
    paths::touch(&unpacked, |p| std::fs::create_dir_all(p))?;
    let file = paths::touch(&archive_path, |p| std::fs::File::open(p))?;
    let mut archive = zip::ZipArchive::new(file)?;
    archive
        .extract(&unpacked)
        .map_err(|error| Error::msg(format!("cannot unpack {}: {error}", archive_path.display())))?;

    // The archive holds one top-level folder; that folder becomes the runtime.
    let target = paths::java().join(major.to_string());
    let _ = std::fs::remove_dir_all(&target);
    let inner = std::fs::read_dir(&unpacked)?
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .find(|path| path.is_dir())
        .ok_or_else(|| Error::msg("the Java archive had no folder inside it"))?;
    paths::touch2(&inner, &target, |a, b| std::fs::rename(a, b))?;
    let _ = std::fs::remove_dir_all(&unpacked);
    let _ = std::fs::remove_file(&archive_path);

    let exe = if cfg!(target_os = "windows") { "java.exe" } else { "java" };
    let path = target.join("bin").join(exe);
    let mut runtime = read_runtime(&path)
        .ok_or_else(|| Error::msg(format!("the downloaded Java {major} will not run")))?;
    runtime.source = "downloaded".to_string();
    Ok(runtime)
}
