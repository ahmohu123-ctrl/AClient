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
fn read_runtime(path: &PathBuf) -> Option<JavaRuntime> {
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
    let mut runtimes: Vec<JavaRuntime> = candidates()
        .into_iter()
        .filter_map(|path| read_runtime(&path))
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
    Err(Error::msg(format!(
        "No Java {major} runtime found. AClient downloads one when it is needed."
    )))
}
