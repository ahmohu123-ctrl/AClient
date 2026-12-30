//! AClient's launcher core.
//!
//! Everything that actually launches Minecraft lives here, with no Tauri types in
//! sight, so it can be built and tested on its own and the desktop shell stays a
//! thin translation layer. The shape follows the study in docs/ARCHITECTURE.md.

pub mod auth;
pub mod db;
pub mod features;
pub mod install;
pub mod java;
pub mod launch;
pub mod mods;
pub mod paths;
pub mod presence;
pub mod update;
pub mod version;

/// One step of a launch as it happens, so the launcher can show what is being fetched
/// rather than guessing. `done`/`total` are counted in the stage's own units (files).
#[derive(Clone, Debug, serde::Serialize)]
pub struct Progress {
    pub stage: String,
    pub done: u64,
    pub total: u64,
    pub label: String,
}

/// Where a launch reports its progress. A plain callback, so the core stays free of any
/// UI type and can be tested without a window.
pub type Report<'a> = &'a mut dyn FnMut(Progress);

use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("database: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("network: {0}")]
    Http(#[from] reqwest::Error),
    #[error("json: {0}")]
    Json(#[from] serde_json::Error),
    #[error("zip: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("{0}")]
    Message(String),
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn msg(text: impl Into<String>) -> Self {
        Error::Message(text.into())
    }
}
