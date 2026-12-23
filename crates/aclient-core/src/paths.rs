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
