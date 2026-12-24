//! Discord Rich Presence over Discord's own IPC socket.
//!
//! Discord does not need an SDK for this: the client listens on a local socket
//! (a named pipe on Windows, a unix socket elsewhere) and speaks a small framed
//! JSON protocol. Every frame is an opcode and a length in little-endian u32,
//! followed by that many bytes of JSON.

use std::io::Write;

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;

#[cfg(windows)]
type Conn = std::fs::File;
#[cfg(unix)]
type Conn = std::os::unix::net::UnixStream;

#[cfg(windows)]
fn open(index: u32) -> std::io::Result<Conn> {
    std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(format!(r"\\.\pipe\discord-ipc-{index}"))
}

#[cfg(unix)]
fn open(index: u32) -> std::io::Result<Conn> {
    let base = std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".to_string());
    std::os::unix::net::UnixStream::connect(format!("{base}/discord-ipc-{index}"))
}

fn write_frame(conn: &mut Conn, opcode: u32, payload: &str) -> std::io::Result<()> {
    let mut header = [0u8; 8];
    header[0..4].copy_from_slice(&opcode.to_le_bytes());
    header[4..8].copy_from_slice(&(payload.len() as u32).to_le_bytes());
    conn.write_all(&header)?;
    conn.write_all(payload.as_bytes())?;
    conn.flush()
}

/// One open conversation with Discord. Dropping it closes the socket, and Discord
/// clears the activity when that happens, so the caller keeps it alive.
pub struct Presence {
    conn: Conn,
}

/// Connect to the running Discord client. The socket is only there while Discord
/// is open, so "Discord is not running" is the ordinary answer, not an error in
/// the launcher.
pub fn connect(client_id: &str) -> Result<Presence, String> {
    for index in 0..10u32 {
        if let Ok(mut conn) = open(index) {
            let handshake = serde_json::json!({ "v": 1, "client_id": client_id }).to_string();
            write_frame(&mut conn, OP_HANDSHAKE, &handshake)
                .map_err(|error| format!("Discord did not answer the handshake: {error}"))?;
            return Ok(Presence { conn });
        }
    }
    Err("Discord is not running".to_string())
}

impl Presence {
    /// What the player is doing: the instance name on top, loader and version below.
    pub fn set_activity(&mut self, details: &str, state: &str) -> Result<(), String> {
        let started = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_millis() as u64)
            .unwrap_or(0);
        let payload = serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": std::process::id(),
                "activity": {
                    "details": details,
                    "state": state,
                    "timestamps": { "start": started }
                }
            },
            "nonce": uuid::Uuid::new_v4().to_string()
        })
        .to_string();
        write_frame(&mut self.conn, OP_FRAME, &payload).map_err(|error| error.to_string())
    }

    /// Take the activity down again.
    pub fn clear(&mut self) -> Result<(), String> {
        let payload = serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": { "pid": std::process::id() },
            "nonce": uuid::Uuid::new_v4().to_string()
        })
        .to_string();
        write_frame(&mut self.conn, OP_FRAME, &payload).map_err(|error| error.to_string())
    }
}
