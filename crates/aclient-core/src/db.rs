//! The launcher's own state: instances, accounts, settings.
//!
//! SQLite holds everything that is not a secret. Access and refresh tokens never
//! land here - they go to the operating system's credential store (see `auth`), so
//! a copied database file contains no credential.

use crate::{paths, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub version: String,
    pub loader: String,
    pub loader_version: Option<String>,
    pub created_at: String,
    pub last_played: Option<String>,
    pub java_major: Option<u32>,
    pub memory_mb: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub name: String,
    /// "offline" or "microsoft"
    pub kind: String,
    pub uuid: String,
    /// Unix seconds; the tokens themselves live in the OS credential store.
    pub expires_at: Option<i64>,
}

pub fn open() -> Result<Connection> {
    paths::ensure()?;
    let connection = Connection::open(paths::db_file())?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&connection)?;
    migrate_readable_folders(&connection)?;
    Ok(connection)
}

fn migrate(connection: &Connection) -> Result<()> {
    connection.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS instances (
            id             TEXT PRIMARY KEY,
            name           TEXT NOT NULL,
            version        TEXT NOT NULL,
            loader         TEXT NOT NULL DEFAULT 'vanilla',
            loader_version TEXT,
            created_at     TEXT NOT NULL,
            last_played    TEXT,
            java_major     INTEGER,
            memory_mb      INTEGER
        );

        CREATE TABLE IF NOT EXISTS accounts (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            kind       TEXT NOT NULL,
            uuid       TEXT NOT NULL,
            expires_at INTEGER,
            active     INTEGER NOT NULL DEFAULT 0
        );
        CREATE UNIQUE INDEX IF NOT EXISTS accounts_active ON accounts(active) WHERE active = 1;

        CREATE TABLE IF NOT EXISTS sessions (
            id            TEXT PRIMARY KEY,
            instance_id   TEXT NOT NULL,
            instance      TEXT NOT NULL,
            version       TEXT NOT NULL,
            loader        TEXT NOT NULL,
            started_at    TEXT NOT NULL,
            ended_at      TEXT,
            started_epoch INTEGER NOT NULL,
            ended_epoch   INTEGER
        );

        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS servers (
            address    TEXT PRIMARY KEY,
            name       TEXT,
            added_at   TEXT NOT NULL,
            last_seen  TEXT
        );
        "#,
    )?;
    Ok(())
}

pub fn list_instances(connection: &Connection) -> Result<Vec<Instance>> {
    let mut statement = connection.prepare(
        "SELECT id, name, version, loader, loader_version, created_at, last_played, java_major, memory_mb
         FROM instances ORDER BY COALESCE(last_played, created_at) DESC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(Instance {
            id: row.get(0)?,
            name: row.get(1)?,
            version: row.get(2)?,
            loader: row.get(3)?,
            loader_version: row.get(4)?,
            created_at: row.get(5)?,
            last_played: row.get(6)?,
            java_major: row.get(7)?,
            memory_mb: row.get(8)?,
        })
    })?;
    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
}

pub fn create_instance(connection: &Connection, instance: &Instance) -> Result<()> {
    connection.execute(
        "INSERT INTO instances (id, name, version, loader, loader_version, created_at, java_major, memory_mb)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            instance.id,
            instance.name,
            instance.version,
            instance.loader,
            instance.loader_version,
            instance.created_at,
            instance.java_major,
            instance.memory_mb
        ],
    )?;
    std::fs::create_dir_all(instance_dir(&instance.id))?;
    Ok(())
}

/// The folder name a person can read: the loader and the version it was made for,
/// with a counter when that name is already taken on disk or in the database. The
/// instance's id is this slug, so the folder on disk says what the instance is
/// instead of showing a UUID.
pub fn instance_slug(connection: &Connection, loader: &str, version: &str) -> Result<String> {
    let raw = format!("{}-{}", loader.to_lowercase(), version.to_lowercase());
    let base: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let base = base.trim_matches('-').to_string();
    let base = if base.is_empty() { "instance".to_string() } else { base };
    let mut candidate = base.clone();
    let mut counter = 2;
    loop {
        let taken: Option<i64> = connection
            .query_row("SELECT 1 FROM instances WHERE id = ?1", params![candidate], |row| row.get(0))
            .optional()?;
        if taken.is_none() && !paths::instances().join(&candidate).exists() {
            return Ok(candidate);
        }
        candidate = format!("{base}-{counter}");
        counter += 1;
    }
}

fn looks_like_uuid(value: &str) -> bool {
    value.len() == 36
        && value.chars().filter(|c| *c == '-').count() == 4
        && value.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

/// Instances made before folders were readable were named by a UUID, so their folders
/// are UUIDs. Each one is renamed to the slug its loader and version give it, and the
/// database follows: the instance's own row, and the sessions it already recorded.
fn migrate_readable_folders(connection: &Connection) -> Result<()> {
    let rows: Vec<(String, String, String)> = {
        let mut statement = connection.prepare("SELECT id, version, loader FROM instances")?;
        let mapped = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
        mapped.collect::<std::result::Result<Vec<_>, _>>()?
    };
    for (id, version, loader) in rows {
        if !looks_like_uuid(&id) {
            continue;
        }
        let slug = instance_slug(connection, &loader, &version)?;
        let old = paths::instances().join(&id);
        let new = paths::instances().join(&slug);
        if old.exists() {
            std::fs::rename(&old, &new)?;
        }
        connection.execute("UPDATE instances SET id = ?1 WHERE id = ?2", params![slug, id])?;
        connection.execute("UPDATE sessions SET instance_id = ?1 WHERE instance_id = ?2", params![slug, id])?;
    }
    Ok(())
}

pub fn instance_dir(id: &str) -> PathBuf {
    paths::instances().join(id)
}

pub fn delete_instance(connection: &Connection, id: &str) -> Result<()> {
    connection.execute("DELETE FROM instances WHERE id = ?1", params![id])?;
    let dir = instance_dir(id);
    if dir.exists() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}

pub fn mark_played(connection: &Connection, id: &str, when: &str) -> Result<()> {
    connection.execute(
        "UPDATE instances SET last_played = ?2 WHERE id = ?1",
        params![id, when],
    )?;
    Ok(())
}

pub fn active_account(connection: &Connection) -> Result<Option<Account>> {
    let mut statement = connection.prepare(
        "SELECT id, name, kind, uuid, expires_at FROM accounts WHERE active = 1 LIMIT 1",
    )?;
    let mut rows = statement.query([])?;
    if let Some(row) = rows.next()? {
        Ok(Some(Account {
            id: row.get(0)?,
            name: row.get(1)?,
            kind: row.get(2)?,
            uuid: row.get(3)?,
            expires_at: row.get(4)?,
        }))
    } else {
        Ok(None)
    }
}

pub fn set_active_account(connection: &Connection, account: &Account) -> Result<()> {
    connection.execute("UPDATE accounts SET active = 0", [])?;
    connection.execute(
        "INSERT INTO accounts (id, name, kind, uuid, expires_at, active)
         VALUES (?1, ?2, ?3, ?4, ?5, 1)
         ON CONFLICT(id) DO UPDATE SET name = ?2, kind = ?3, uuid = ?4, expires_at = ?5, active = 1",
        params![account.id, account.name, account.kind, account.uuid, account.expires_at],
    )?;
    Ok(())
}

pub fn get_setting(connection: &Connection, key: &str) -> Result<Option<String>> {
    let mut statement = connection.prepare("SELECT value FROM settings WHERE key = ?1")?;
    let mut rows = statement.query(params![key])?;
    if let Some(row) = rows.next()? {
        Ok(Some(row.get(0)?))
    } else {
        Ok(None)
    }
}

pub fn set_setting(connection: &Connection, key: &str, value: &str) -> Result<()> {
    connection.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = ?2",
        params![key, value],
    )?;
    Ok(())
}

/// One launch: what was started, when, and when it ended. The launcher writes these
/// itself, so playtime and recent activity are read from real records rather than
/// guessed at from the instance's last-played stamp.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Session {
    pub id: String,
    pub instance: String,
    pub version: String,
    pub loader: String,
    pub started_at: String,
    pub ended_at: Option<String>,
}

pub fn start_session(
    connection: &Connection,
    instance_id: &str,
    instance: &str,
    version: &str,
    loader: &str,
    started_at: &str,
    started_epoch: i64,
) -> Result<String> {
    let id = uuid::Uuid::new_v4().to_string();
    connection.execute(
        "INSERT INTO sessions (id, instance_id, instance, version, loader, started_at, started_epoch)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, instance_id, instance, version, loader, started_at, started_epoch],
    )?;
    Ok(id)
}

pub fn end_session(connection: &Connection, id: &str, ended_at: &str, ended_epoch: i64) -> Result<()> {
    connection.execute(
        "UPDATE sessions SET ended_at = ?2, ended_epoch = ?3 WHERE id = ?1",
        params![id, ended_at, ended_epoch],
    )?;
    Ok(())
}

pub fn sessions_recent(connection: &Connection, limit: usize) -> Result<Vec<Session>> {
    let mut statement = connection.prepare(
        "SELECT id, instance, version, loader, started_at, ended_at
         FROM sessions ORDER BY started_epoch DESC LIMIT ?1",
    )?;
    let rows = statement.query_map(params![limit as i64], |row| {
        Ok(Session {
            id: row.get(0)?,
            instance: row.get(1)?,
            version: row.get(2)?,
            loader: row.get(3)?,
            started_at: row.get(4)?,
            ended_at: row.get(5)?,
        })
    })?;
    let mut sessions = Vec::new();
    for row in rows {
        sessions.push(row?);
    }
    Ok(sessions)
}

/// Total played, number of finished sessions, and the longest one, in seconds.
pub fn playtime(connection: &Connection) -> Result<(i64, i64, i64)> {
    let mut statement = connection.prepare(
        "SELECT COUNT(*),
                COALESCE(SUM(ended_epoch - started_epoch), 0),
                COALESCE(MAX(ended_epoch - started_epoch), 0)
         FROM sessions WHERE ended_epoch IS NOT NULL AND ended_epoch > started_epoch",
    )?;
    let mut rows = statement.query([])?;
    if let Some(row) = rows.next()? {
        Ok((row.get(1)?, row.get(0)?, row.get(2)?))
    } else {
        Ok((0, 0, 0))
    }
}
