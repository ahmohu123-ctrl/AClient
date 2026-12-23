//! Where AClient keeps its files.
//!
//! One root per platform, and everything - database, instances, Java runtimes,
//! downloaded libraries and assets - lives under it, so uninstalling is deleting
//! one folder.

use std::path::PathBuf;

pub fn root() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("AClient")
}

/// Windows refuses a path longer than 260 characters unless it is written in its
/// extended-length form, and a loader's own library names push our folders past that -
/// NeoForge's patched client alone adds a hundred characters. The prefix is added only
/// where we touch the disk; the paths we pass around and show stay the plain ones.
pub fn long(path: &std::path::Path) -> PathBuf {
    #[cfg(windows)]
    {
        let text = path.to_string_lossy();
        // Only the paths that would actually break get the prefix: everything else keeps
        // the plain form it has always used, so nothing that works today changes.
        if !path.is_absolute()
            || text.starts_with("\\\\?\\")
            || text.starts_with("\\\\")
            || text.len() < 240
        {
            return path.to_path_buf();
        }
        return PathBuf::from(format!("\\\\?\\{text}"));
    }
    #[cfg(not(windows))]
    {
        path.to_path_buf()
    }
}

pub fn ensure() -> std::io::Result<PathBuf> {
    let root = root();
    for dir in [
        root.clone(),
        instances(),
        java(),
        libraries(),
        assets(),
        versions(),
        backups(),
    ] {
        std::fs::create_dir_all(dir)?;
    }
    Ok(root)
}

pub fn db_file() -> PathBuf {
    root().join("aclient.db")
}

pub fn instances() -> PathBuf {
    root().join("instances")
}

pub fn java() -> PathBuf {
    root().join("java")
}

pub fn libraries() -> PathBuf {
    root().join("libraries")
}

pub fn assets() -> PathBuf {
    root().join("assets")
}

pub fn versions() -> PathBuf {
    root().join("versions")
}

pub fn backups() -> PathBuf {
    root().join("backups")
}
