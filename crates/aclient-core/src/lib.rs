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
