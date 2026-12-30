//! AClient's desktop shell.
//!
//! The shell is a thin translation layer: every command here is one user-visible
//! operation and does its work in `aclient-core`, which knows nothing about Tauri.

use aclient_core::{install, auth, db, features, java, launch, presence, update, version};
use chrono::Utc;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIcon;
use tauri::{Emitter, Manager, State};

/// Whether the launcher is meant to be living in the tray right now: the window's
/// close button hides instead of quitting while it is set.
static TRAY_ON: AtomicBool = AtomicBool::new(false);

struct AppState {
    connection: Mutex<rusqlite::Connection>,
    /// The open Discord conversation, kept alive for as long as the activity is up.
    presence: Mutex<Option<presence::Presence>>,
    /// The tray icon, while the player wants one. Dropping it removes the icon.
    tray: Mutex<Option<TrayIcon>>,
}

/// The Discord application AClient posts presence as. Discord will only show an
/// activity that belongs to a registered application, so this is a real id and not
/// a placeholder: leave it empty and the launcher reports that presence is not set
/// up rather than connecting and showing nothing.
const DISCORD_CLIENT_ID: &str = match option_env!("ACLIENT_DISCORD_ID") {
    Some(id) => id,
    None => "",
};

fn connection<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, rusqlite::Connection>, String> {
    state.connection.lock().map_err(|error| error.to_string())
}

#[derive(Serialize)]
struct InstanceView {
    id: String,
    name: String,
    version: String,
    loader: String,
    loader_version: Option<String>,
    created_at: String,
    last_played: Option<String>,
    java_major: Option<u32>,
    /// Bytes the instance actually occupies on disk, walked from its folder. The
    /// Versions screen shows this, so it is measured and never estimated.
    size_bytes: u64,
}

/// Sum of every file under a folder, following the tree as it is on disk right now.
fn folder_bytes(path: &std::path::Path) -> u64 {
    let mut total = 0u64;
    let Ok(entries) = std::fs::read_dir(path) else { return 0 };
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            total += folder_bytes(&entry.path());
        } else {
            total += meta.len();
        }
    }
    total
}

#[tauri::command]
fn instances_list(state: State<AppState>) -> Result<Vec<InstanceView>, String> {
    let connection = connection(&state)?;
    let instances = db::list_instances(&connection).map_err(|error| error.to_string())?;
    Ok(instances
        .into_iter()
        .map(|instance| InstanceView {
            size_bytes: folder_bytes(&db::instance_dir(&instance.id)),
            id: instance.id,
            name: instance.name,
            version: instance.version,
            loader: instance.loader,
            loader_version: instance.loader_version,
            created_at: instance.created_at,
            last_played: instance.last_played,
            java_major: instance.java_major,
        })
        .collect())
}

/// Where the installed versions live on this machine, so the Versions screen can name
/// the real folder instead of a path out of a mockup.
/// A line of front-end timing, appended to <data>/AClient/perf.log. The Windows job reads
/// that file so "the app feels heavy" can be answered with numbers.
#[tauri::command]
fn perf_note(line: String) {
    use std::io::Write;
    let dir = aclient_core::paths::root();
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("perf.log"))
    {
        let _ = writeln!(file, "{line}");
    }
}

#[tauri::command]
fn instances_root() -> String {
    aclient_core::paths::instances().to_string_lossy().to_string()
}

#[tauri::command]
fn instance_create(state: State<AppState>, name: String, version: String, loader: String) -> Result<String, String> {
    let connection = connection(&state)?;
    // The id is the folder name, so it is the loader and the version with a counter
    // when that name is already taken: instances/fabric-26.4.1, then -2, -3.
    let id = db::instance_slug(&connection, &loader, &version).map_err(|error| error.to_string())?;
    let instance = db::Instance {
        id: id.clone(),
        name,
        version,
        loader,
        loader_version: None,
        created_at: Utc::now().to_rfc3339(),
        last_played: None,
        java_major: None,
        memory_mb: None,
    };
    db::create_instance(&connection, &instance).map_err(|error| error.to_string())?;
    Ok(id)
}

#[tauri::command]
fn instance_delete(state: State<AppState>, id: String) -> Result<(), String> {
    let connection = connection(&state)?;
    db::delete_instance(&connection, &id).map_err(|error| error.to_string())
}

#[tauri::command]
fn versions_list() -> Result<serde_json::Value, String> {
    let manifest = version::manifest().map_err(|error| error.to_string())?;
    Ok(serde_json::json!({
        "latest": { "release": manifest.latest.release, "snapshot": manifest.latest.snapshot },
        "versions": manifest.versions.iter().map(|entry| serde_json::json!({
            "id": entry.id, "type": entry.kind, "url": entry.url, "releaseTime": entry.release_time
        })).collect::<Vec<_>>()
    }))
}

#[tauri::command]
fn java_list() -> Vec<serde_json::Value> {
    java::find_all()
        .into_iter()
        .map(|runtime| serde_json::json!({
            "path": runtime.path, "major": runtime.major,
            "version": runtime.version, "source": runtime.source
        }))
        .collect()
}

#[tauri::command]
fn account_offline(state: State<AppState>, name: String) -> Result<serde_json::Value, String> {
    let connection = connection(&state)?;
    let account = auth::offline_account(&name);
    db::set_active_account(&connection, &account).map_err(|error| error.to_string())?;
    Ok(serde_json::json!({
        "id": account.id, "name": account.name, "kind": account.kind, "uuid": account.uuid
    }))
}

#[tauri::command]
fn account_active(state: State<AppState>) -> Result<Option<serde_json::Value>, String> {
    let connection = connection(&state)?;
    let account = db::active_account(&connection).map_err(|error| error.to_string())?;
    Ok(account.map(|account| serde_json::json!({
        "id": account.id, "name": account.name, "kind": account.kind, "uuid": account.uuid
    })))
}

#[tauri::command]
fn microsoft_begin_login() -> Result<serde_json::Value, String> {
    match auth::begin_device_login() {
        Ok(code) => Ok(serde_json::json!({
            "user_code": code.user_code, "verification_uri": code.verification_uri,
            "expires_in": code.expires_in, "interval": code.interval
        })),
        Err(error) => Err(error.to_string()),
    }
}

/// Launch an instance end to end: resolve the version, make sure its files are on
/// disk, find a Java that fits, build the command line and start the game.
///
/// Every step writes a line to the instance's own launch log, and a step that fails
/// writes the reason there too. A loader that stops installing halfway is then
/// visible in the file, not only in the window that was watching.
/// Put AClient in the system tray: an icon with a menu that brings the window back
/// or quits, and a window whose close button hides instead of exiting.
fn build_tray(app: &tauri::AppHandle) -> Result<TrayIcon, String> {
    let show = MenuItem::with_id(app, "show", "Show AClient", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let quit = MenuItem::with_id(app, "quit", "Quit AClient", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let menu = Menu::with_items(app, &[&show, &quit]).map_err(|error| error.to_string())?;
    let mut builder = tauri::tray::TrayIconBuilder::with_id("aclient")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .tooltip("AClient")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app).map_err(|error| error.to_string())
}

#[tauri::command]
fn tray_set(app: tauri::AppHandle, state: State<AppState>, on: bool) -> Result<(), String> {
    let mut slot = state.tray.lock().map_err(|error| error.to_string())?;
    if on {
        if slot.is_none() {
            *slot = Some(build_tray(&app)?);
        }
        TRAY_ON.store(true, Ordering::Relaxed);
    } else {
        *slot = None;
        TRAY_ON.store(false, Ordering::Relaxed);
    }
    Ok(())
}

/// Playtime from the launcher's own launch records: total, session count and the
/// longest single session, in seconds.
#[tauri::command]
fn playtime_stats(state: State<AppState>) -> Result<serde_json::Value, String> {
    let connection = connection(&state)?;
    let (seconds, sessions, longest) = db::playtime(&connection).map_err(|error| error.to_string())?;
    Ok(serde_json::json!({ "seconds": seconds, "sessions": sessions, "longest": longest }))
}

/// The last few launches, newest first.
#[tauri::command]
fn recent_launches(state: State<AppState>, limit: usize) -> Result<serde_json::Value, String> {
    let connection = connection(&state)?;
    let sessions = db::sessions_recent(&connection, limit.min(20)).map_err(|error| error.to_string())?;
    serde_json::to_value(sessions).map_err(|error| error.to_string())
}

/// Post what the player is doing to Discord. The connection is kept in the app
/// state: Discord clears the activity as soon as the socket closes.
#[tauri::command]
fn presence_set(state: State<AppState>, details: String, state_text: String) -> Result<String, String> {
    if DISCORD_CLIENT_ID.is_empty() {
        return Err("no Discord application id is set for this build".to_string());
    }
    let mut slot = state.presence.lock().map_err(|error| error.to_string())?;
    if slot.is_none() {
        *slot = Some(presence::connect(DISCORD_CLIENT_ID)?);
    }
    match slot.as_mut() {
        Some(client) => {
            client.set_activity(&details, &state_text)?;
            Ok("on".to_string())
        }
        None => Err("Discord is not running".to_string()),
    }
}

#[tauri::command]
fn presence_clear(state: State<AppState>) -> Result<(), String> {
    let mut slot = state.presence.lock().map_err(|error| error.to_string())?;
    if let Some(mut client) = slot.take() {
        let _ = client.clear();
    }
    Ok(())
}

/// Whether AClient itself has a newer release. Runs off the UI thread: it is a
/// network call, and a slow answer must never freeze a window.
#[tauri::command]
async fn update_check() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| match update::latest() {
        Ok(Some(release)) => Ok(serde_json::json!({ "version": release.version, "url": release.url })),
        Ok(None) => Ok(serde_json::Value::Null),
        Err(error) => Err(error.to_string()),
    })
    .await
    .map_err(|error| error.to_string())?
}

/// A Java executable the player typed or pasted: the file has to exist, and it has
/// to answer `-version`, so a wrong path is caught here and not at launch.
#[tauri::command]
async fn java_check(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let file = std::path::Path::new(&path);
        if !file.is_file() {
            return Err(format!("no file at {path}"));
        }
        let output = std::process::Command::new(file)
            .arg("-version")
            .output()
            .map_err(|error| format!("that file did not run as Java: {error}"))?;
        let text = String::from_utf8_lossy(&output.stderr);
        let first = text.lines().next().unwrap_or("").trim().to_string();
        if first.is_empty() {
            return Err("that file did not answer as Java".to_string());
        }
        Ok(first)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// The runtime a given instance will actually start with, read off this machine:
/// the path pinned on the Settings screen while its file is still there, otherwise
/// the runtime the version asks for. Nothing is downloaded here, so the row says
/// what will happen at launch instead of claiming a runtime that is not there.
#[tauri::command]
async fn instance_java(state: State<'_, AppState>, id: String) -> Result<serde_json::Value, String> {
    let (version_id, stored_major, pinned) = {
        let connection = connection(&state)?;
        let instances = db::list_instances(&connection).map_err(|error| error.to_string())?;
        let instance = instances
            .into_iter()
            .find(|instance| instance.id == id)
            .ok_or_else(|| format!("no instance {id}"))?;
        (
            instance.version,
            instance.java_major,
            db::get_setting(&connection, "java_path").ok().flatten(),
        )
    };
    tauri::async_runtime::spawn_blocking(move || -> Result<serde_json::Value, String> {
        let pinned = pinned.unwrap_or_default();
        if !pinned.is_empty() && std::path::Path::new(&pinned).is_file() {
            let runtime = java::find_all()
                .into_iter()
                .find(|runtime| runtime.path == pinned)
                .or_else(|| java::read_runtime(&std::path::PathBuf::from(&pinned)));
            if let Some(runtime) = runtime {
                return Ok(serde_json::json!({
                    "found": true, "pinned": true, "required": stored_major,
                    "path": runtime.path, "version": runtime.version,
                    "major": runtime.major, "source": "pinned",
                }));
            }
        }
        // What this version asks for, from Mojang's own version file: the instance row
        // only carries it once a launch has stored it.
        let required = stored_major.or_else(|| required_java_major(&version_id));
        let Some(required) = required else {
            return Ok(serde_json::json!({
                "found": false, "pinned": false, "required": null,
                "note": "Mojang's version list did not answer, so the runtime is chosen when the game starts",
            }));
        };
        match java::find_for(required) {
            Ok(runtime) => Ok(serde_json::json!({
                "found": true, "pinned": false, "required": required,
                "path": runtime.path, "version": runtime.version,
                "major": runtime.major, "source": runtime.source,
            })),
            Err(_) => Ok(serde_json::json!({
                "found": false, "pinned": false, "required": required,
                "note": format!("No Java {required} on this machine - AClient downloads it when the game starts"),
            })),
        }
    })
    .await
    .map_err(|error| error.to_string())?
}

/// The Java major a Minecraft version asks for, from Mojang's own version file.
fn required_java_major(version_id: &str) -> Option<u32> {
    let manifest = version::manifest().ok()?;
    let summary = manifest.versions.iter().find(|entry| entry.id == version_id)?;
    let json = version::version_json(&summary.url).ok()?;
    json.java_version.map(|java| java.major_version)
}

/// Total physical memory on this machine, in megabytes, so the memory slider can
/// say what its number means on the machine the player is actually using.
#[tauri::command]
async fn system_memory() -> Option<u64> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "linux")]
        let total = std::fs::read_to_string("/proc/meminfo").ok().and_then(|text| {
            let line = text.lines().find(|line| line.starts_with("MemTotal:"))?.to_string();
            let kilobytes: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
            Some(kilobytes / 1024)
        });
        #[cfg(target_os = "macos")]
        let total = std::process::Command::new("sysctl")
            .args(["-n", "hw.memsize"])
            .output()
            .ok()
            .and_then(|output| {
                let bytes: u64 = String::from_utf8_lossy(&output.stdout).trim().parse().ok()?;
                Some(bytes / 1024 / 1024)
            });
        #[cfg(target_os = "windows")]
        let total = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory",
            ])
            .output()
            .ok()
            .and_then(|output| {
                let bytes: u64 = String::from_utf8_lossy(&output.stdout).trim().parse().ok()?;
                Some(bytes / 1024 / 1024)
            });
        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        let total: Option<u64> = None;
        total
    })
    .await
    .ok()
    .flatten()
}

/// Every setting the launcher keeps, as it is stored. The Settings screen reads
/// this so the controls show what will actually be used, not a copy of a default.
#[tauri::command]
fn settings_all(state: State<AppState>) -> Result<serde_json::Value, String> {
    let connection = connection(&state)?;
    let mut statement = connection
        .prepare("SELECT key, value FROM settings")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?;
    let mut map = serde_json::Map::new();
    for row in rows {
        let (key, value) = row.map_err(|error| error.to_string())?;
        map.insert(key, serde_json::Value::String(value));
    }
    Ok(serde_json::Value::Object(map))
}

#[tauri::command]
fn settings_set(state: State<AppState>, key: String, value: String) -> Result<(), String> {
    let connection = connection(&state)?;
    db::set_setting(&connection, &key, &value).map_err(|error| error.to_string())
}

/// The settings the launch path honours, read the same way the Settings screen
/// writes them: memory, JVM flags, window size and fullscreen.
fn launch_settings(connection: &rusqlite::Connection) -> launch::LaunchSettings {
    let read = |key: &str| db::get_setting(connection, key).ok().flatten();
    launch::LaunchSettings {
        memory_mb: read("memory_mb").and_then(|value| value.parse().ok()),
        jvm_args: read("jvm_args")
            .map(|value| value.split_whitespace().map(str::to_string).collect())
            .unwrap_or_default(),
        width: read("width").and_then(|value| value.parse().ok()),
        height: read("height").and_then(|value| value.parse().ok()),
        fullscreen: read("fullscreen").as_deref() == Some("1"),
    }
}

#[tauri::command]
fn instance_launch(
    state: State<AppState>,
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: String,
) -> Result<serde_json::Value, String> {
    let connection = connection(&state)?;
    let instances = db::list_instances(&connection).map_err(|error| error.to_string())?;
    let instance = instances
        .into_iter()
        .find(|instance| instance.id == id)
        .ok_or_else(|| format!("no instance {id}"))?;

    let instance_dir = db::instance_dir(&instance.id);
    let step = |line: &str| launch::note(&instance_dir, line);
    // Progress the front end can draw: every stage reports where it is, so PLAY's bar
    // shows what is being fetched and how much of it is left.
    let progress_window = window.clone();
    let mut report = move |progress: aclient_core::Progress| {
        let _ = progress_window.emit(
            "launch-progress",
            serde_json::json!({
                "stage": progress.stage,
                "done": progress.done,
                "total": progress.total,
                "label": progress.label,
            }),
        );
    };
    let failed = |stage: &str, error: String| {
        launch::note(&instance_dir, &format!("AClient: {stage} failed: {error}"));
        error
    };

    // "Keep a copy of the game log": the launch about to start overwrites the log of
    // the last one, so the last one is copied into the instance's logs folder first.
    if db::get_setting(&connection, "keep_log").ok().flatten().as_deref() == Some("1") {
        let stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        if let Some(kept) = launch::keep_log(&instance_dir, &stamp) {
            step(&format!("AClient: kept the previous game log as {kept}"));
        }
    }
    launch::restart_log(&instance_dir);
    step(&format!(
        "AClient: launch of {} ({}) started",
        instance.version, instance.loader
    ));

    let account = db::active_account(&connection)
        .map_err(|error| failed("reading the account", error.to_string()))?
        .ok_or_else(|| "no account yet".to_string())?;

    let manifest = version::manifest().map_err(|error| failed("the version list", error.to_string()))?;
    let summary = manifest
        .versions
        .iter()
        .find(|entry| entry.id == instance.version)
        .ok_or_else(|| format!("Mojang does not list version {}", instance.version))?
        .clone();

    // The world is copied before the game can touch it: a crash mid-session never
    // costs the player their build.
    let backups = features::backup_worlds(&instance.id, &instance_dir)
        .map_err(|error| failed("the world backup", error.to_string()))?;

    step(&format!("AClient: preparing {} ({})", summary.id, instance.loader));
    let mut prepared = version::prepare_loaded(&summary, &instance.loader)
        .map_err(|error| failed("preparing the version files", error.to_string()))?;
    // The runtime this version needs, downloaded into AClient's own folder when the
    // machine does not have it.
    let mut runtime = java::ensure_for(prepared.java_major, Some(&mut report))
        .map_err(|error| failed("the Java runtime", error.to_string()))?;
    // A runtime the player pinned on the Settings screen is used while the file is
    // still on the machine; otherwise the one this version asks for is used.
    if let Some(path) = db::get_setting(&connection, "java_path").ok().flatten() {
        if !path.is_empty() && std::path::Path::new(&path).is_file() {
            step(&format!("AClient: using the Java runtime chosen in Settings ({path})"));
            runtime.path = path;
        }
    }
    // A Forge-family loader installs by running the installer's own programs on the
    // vanilla jar; until that has happened the loader will not start.
    if let Some(installer) = prepared.loader_install.clone() {
        step(&format!("AClient: installing the {} loader", instance.loader));
        install::run(&installer, &mut prepared, &runtime)
            .map_err(|error| failed("the loader install", error.to_string()))?;
        step("AClient: the loader install finished");
    }
    let settings = launch_settings(&connection);
    let plan = launch::plan(&instance, &account, &prepared, &runtime, &settings)
        .map_err(|error| failed("building the command line", error.to_string()))?;
    // The companion overlay needs Fabric's resource loader for its font; without it
    // the game reloads vanilla only and every string it draws is a box.
    match features::ensure_companion_support(&instance_dir, &instance.version, &instance.loader) {
        Ok(Some(file)) => step(&format!("AClient: installed Fabric API for the companion overlay ({file})")),
        Ok(None) => {}
        Err(error) => step(&format!("AClient: Fabric API for the companion could not be installed: {error}")),
    }

    step(&format!(
        "AClient: starting {} with {} arguments, {} characters",
        plan.program,
        plan.args.len(),
        plan.args.iter().map(|argument| argument.len() + 3).sum::<usize>()
    ));
    let mut child = launch::start(&plan).map_err(|error| failed("starting Java", error.to_string()))?;
    let pid = child.id();
    step(&format!("AClient: Java started, pid {pid}"));

    db::mark_played(&connection, &instance.id, &Utc::now().to_rfc3339())
        .map_err(|error| error.to_string())?;

    // The launch record: playtime and recent activity are read from these rows, so
    // they are written when the game starts and closed when its process ends.
    let started = Utc::now();
    let session = db::start_session(
        &connection,
        &instance.id,
        &instance.name,
        &instance.version,
        &instance.loader,
        &started.to_rfc3339(),
        started.timestamp(),
    )
    .map_err(|error| error.to_string())?;

    // "Close launcher when game starts" is a setting the player can turn on, so it
    // has to do what it says: the window goes away once Java is running.
    if db::get_setting(&connection, "close_on_launch").ok().flatten().as_deref() == Some("1") {
        let _ = window.hide();
    }

    // Discord presence, only when the player turned it on.
    if db::get_setting(&connection, "discord_rpc").ok().flatten().as_deref() == Some("1")
        && !DISCORD_CLIENT_ID.is_empty()
    {
        let details = format!("{} {}", instance.name, instance.version);
        let state_text = format!("{} · {}", instance.loader, instance.version);
        if let Ok(mut slot) = state.presence.lock() {
            if slot.is_none() {
                *slot = presence::connect(DISCORD_CLIENT_ID).ok();
            }
            if let Some(client) = slot.as_mut() {
                let _ = client.set_activity(&details, &state_text);
            }
        }
    }

    // One watcher for the life of the game: it closes the launch record and takes
    // the presence down when the process ends.
    {
        let handle = app.clone();
        std::thread::spawn(move || {
            let _ = child.wait();
            if let Some(state) = handle.try_state::<AppState>() {
                if let Ok(connection) = state.connection.lock() {
                    let ended = Utc::now();
                    let _ = db::end_session(&connection, &session, &ended.to_rfc3339(), ended.timestamp());
                    // "Bring the launcher back when the game closes": with the window
                    // hidden to the tray or closed on launch, the launcher comes back
                    // by itself when Java exits.
                    if db::get_setting(&connection, "reopen_on_exit").ok().flatten().as_deref() == Some("1") {
                        if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                }
                if let Ok(mut slot) = state.presence.lock() {
                    if let Some(mut client) = slot.take() {
                        let _ = client.clear();
                    }
                }
            }
        });
    }

    Ok(serde_json::json!({
        "pid": pid,
        "java": plan.program,
        "version": prepared.version_id,
        "loader": prepared.loader,
        "assets_downloaded": version::download_assets(&prepared.asset_index, Some(&mut report)).map_err(|error| error.to_string())?,
        "worlds_backed_up": backups.len(),
    }))
}


/// The tail of an instance's own log, so the launcher (and CI) can report what the
/// game itself said, rather than what the launcher hopes it said.
#[tauri::command]
fn instance_log(id: String, lines: usize) -> Result<String, String> {
    // The game writes logs/latest.log; if it never got that far, the launcher's own
    // capture of the process output is the thing that says why.
    let dir = db::instance_dir(&id);
    let game_log = dir.join("logs").join("latest.log");
    let our_log = dir.join("aclient-launch.log");
    let path = if game_log.is_file() { game_log } else { our_log };
    let text = std::fs::read_to_string(&path).map_err(|error| error.to_string())?;
    let all: Vec<&str> = text.lines().collect();
    let start = all.len().saturating_sub(lines.max(1));
    Ok(all[start..].join("\n"))
}

#[tauri::command]
fn crash_latest(id: String) -> Result<Option<features::CrashReport>, String> {
    features::latest_crash(&db::instance_dir(&id)).map_err(|error| error.to_string())
}

/// Install a Modrinth project into an instance: the newest build that matches the
/// instance's own version and loader, in the instance's mods folder.
/// The mods in his instances that Modrinth says have a newer version. The question is
/// asked per instance with the jars' own hashes, so a row only exists when a real newer
/// file exists; a jar Modrinth has never seen is not a row.
#[tauri::command]
fn mod_updates(state: State<AppState>) -> Result<Vec<features::ModUpdate>, String> {
    let connection = connection(&state)?;
    let instances = db::list_instances(&connection).map_err(|error| error.to_string())?;
    let mut rows = Vec::new();
    for instance in instances.iter().take(3) {
        let dir = db::instance_dir(&instance.id);
        if let Ok(found) = features::mod_updates(&dir, &instance.id, &instance.name) {
            rows.extend(found);
        }
    }
    Ok(rows)
}

#[tauri::command]
fn mod_install(state: State<AppState>, id: String, project: String) -> Result<String, String> {
    let connection = connection(&state)?;
    let instances = db::list_instances(&connection).map_err(|error| error.to_string())?;
    let instance = instances
        .into_iter()
        .find(|instance| instance.id == id)
        .ok_or_else(|| format!("no instance {id}"))?;
    features::install_mod(&db::instance_dir(&instance.id), &instance.version, &instance.loader, &project)
        .map_err(|error| error.to_string())
}

/// The jars that are actually in an instance's mods folder.
#[tauri::command]
fn mods_installed(id: String) -> Result<Vec<features::InstalledMod>, String> {
    Ok(features::list_mods(&db::instance_dir(&id)))
}

#[tauri::command]
fn mod_set_enabled(id: String, file: String, enabled: bool) -> Result<String, String> {
    features::set_mod_enabled(&db::instance_dir(&id), &file, enabled).map_err(|error| error.to_string())
}

#[tauri::command]
fn backups_list(id: String) -> Result<Vec<features::Backup>, String> {
    features::list_backups(&id).map_err(|error| error.to_string())
}

#[tauri::command]
fn backup_worlds(id: String) -> Result<Vec<features::Backup>, String> {
    features::backup_worlds(&id, &db::instance_dir(&id)).map_err(|error| error.to_string())
}

#[tauri::command]
fn restore_backup(id: String, backup: String) -> Result<String, String> {
    features::restore_backup(&id, &db::instance_dir(&id), &backup).map_err(|error| error.to_string())
}

#[tauri::command]
fn server_check(host: String, version: String) -> Result<features::ServerCheck, String> {
    features::check_server(&host, &version).map_err(|error| error.to_string())
}

#[tauri::command]
fn instance_repair(version: String) -> Result<features::RepairReport, String> {
    features::repair(&version).map_err(|error| error.to_string())
}

/// One thing AClient fetched onto this machine: a version, a Java runtime, the shared
/// libraries and assets, or a mod jar it put into an instance.
#[derive(serde::Serialize)]
struct DownloadRow {
    kind: String,
    name: String,
    detail: String,
    path: String,
    bytes: u64,
    modified_ms: u64,
}

#[derive(serde::Serialize)]
struct Downloads {
    root: String,
    rows: Vec<DownloadRow>,
}

fn modified_ms(path: &std::path::Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|delta| delta.as_millis() as u64)
        .unwrap_or(0)
}

fn file_count(path: &std::path::Path) -> usize {
    let Ok(entries) = std::fs::read_dir(path) else { return 0 };
    let mut total = 0;
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            total += file_count(&entry.path());
        } else {
            total += 1;
        }
    }
    total
}

fn row(kind: &str, name: String, detail: String, path: &std::path::Path) -> DownloadRow {
    DownloadRow {
        kind: kind.to_string(),
        name,
        detail,
        path: path.to_string_lossy().to_string(),
        bytes: folder_bytes(path),
        modified_ms: modified_ms(path),
    }
}

/// What AClient has really fetched onto this machine, read from its own folder rather
/// than remembered: the versions it installed, the Java runtimes it downloaded, the
/// libraries and assets the game starts from, and the mod jars sitting in instances.
/// The Downloads screen lists exactly this, so it cannot show a file that is not there.
#[tauri::command]
fn downloads_list() -> Downloads {
    let mut rows = Vec::new();

    if let Ok(entries) = std::fs::read_dir(aclient_core::paths::versions()) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            rows.push(row(
                "version",
                entry.file_name().to_string_lossy().to_string(),
                "Client jar, version metadata and the library list the game starts from".to_string(),
                &path,
            ));
        }
    }

    if let Ok(entries) = std::fs::read_dir(aclient_core::paths::java()) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            rows.push(row(
                "java",
                entry.file_name().to_string_lossy().to_string(),
                "Java runtime AClient downloaded to run this game".to_string(),
                &path,
            ));
        }
    }

    let libraries = aclient_core::paths::libraries();
    rows.push(row(
        "libraries",
        "Libraries".to_string(),
        format!("{} jars the game loads at start", file_count(&libraries)),
        &libraries,
    ));

    let assets = aclient_core::paths::assets();
    rows.push(row(
        "assets",
        "Assets".to_string(),
        format!("{} objects: textures, sounds and languages", file_count(&assets)),
        &assets,
    ));

    if let Ok(instances) = std::fs::read_dir(aclient_core::paths::instances()) {
        for instance in instances.flatten() {
            let folder = instance.file_name().to_string_lossy().to_string();
            let mods = instance.path().join("mods");
            let Ok(entries) = std::fs::read_dir(&mods) else { continue };
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.ends_with(".jar") && !name.ends_with(".jar.disabled") {
                    continue;
                }
                let path = entry.path();
                let off = name.ends_with(".disabled");
                rows.push(DownloadRow {
                    kind: "mod".to_string(),
                    name,
                    detail: if off {
                        format!("in {folder}, switched off")
                    } else {
                        format!("in {folder}")
                    },
                    path: path.to_string_lossy().to_string(),
                    bytes: std::fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0),
                    modified_ms: modified_ms(&path),
                });
            }
        }
    }

    // Newest first: what a player just downloaded is the thing they came here to find.
    rows.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Downloads {
        root: aclient_core::paths::root().to_string_lossy().to_string(),
        rows,
    }
}

/// Opens a folder in the machine's own file manager, so "where did this go" ends at the
/// real folder instead of a path in a label.
#[tauri::command]
fn downloads_open(path: String) -> Result<(), String> {
    let target = std::path::PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("{path} is not on this machine any more"));
    }
    #[cfg(windows)]
    let mut command = std::process::Command::new("explorer");
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");
    command
        .arg(&target)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("could not open {path}: {error}"))
}

/// Whether the game started with this pid is still running, so PLAY can read RUNNING
/// while it is up and go back to PLAY the moment the player quits.
#[tauri::command]
fn instance_alive(pid: u32) -> bool {
    #[cfg(windows)]
    {
        let filter = format!("PID eq {pid}");
        match std::process::Command::new("tasklist").args(["/FI", &filter, "/NH"]).output() {
            Ok(output) => String::from_utf8_lossy(&output.stdout).contains(&pid.to_string()),
            Err(_) => false,
        }
    }
    #[cfg(not(windows))]
    {
        std::path::Path::new(&format!("/proc/{pid}")).exists()
    }
}

/// What else is running on this machine and how much memory it is holding. Focus mode
/// asks this before the game starts, so the player can make room instead of finding out
/// after the game has already stuttered.
///
/// Read from the system's own process list rather than a snapshot the launcher keeps:
/// the numbers are the machine's, at the moment the screen opens.
#[tauri::command]
fn background_apps() -> Vec<serde_json::Value> {
    // Processes the launcher must never offer to close: the Windows shell itself, the
    // pieces that keep a session alive, the launcher, and anything Java - the game is
    // about to be one of those.
    const KEEP: &[&str] = &[
        "system", "registry", "memory compression", "smss.exe", "csrss.exe", "wininit.exe",
        "winlogon.exe", "services.exe", "lsass.exe", "svchost.exe", "dwm.exe",
        "fontdrvhost.exe", "ctfmon.exe", "explorer.exe", "sihost.exe", "taskhostw.exe",
        "runtimebroker.exe", "searchhost.exe", "startmenuexperiencehost.exe",
        "shellexperiencehost.exe", "textinputhost.exe", "dllhost.exe", "msmpeng.exe",
        "securityhealthservice.exe", "audiodg.exe", "spoolsv.exe", "wudfhost.exe",
        "conhost.exe", "tasklist.exe", "acliett.exe", "aclient.exe", "java.exe", "javaw.exe",
        "powershell.exe", "pwsh.exe", "cmd.exe", "node.exe", "msedgewebview2.exe",
    ];

    let mut apps: Vec<serde_json::Value> = Vec::new();
    #[cfg(windows)]
    {
        let output = std::process::Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .output();
        let Ok(output) = output else { return apps };
        let text = String::from_utf8_lossy(&output.stdout).to_string();
        for line in text.lines() {
            let cells: Vec<&str> = line.trim().trim_matches('"').split("\",\"").collect();
            if cells.len() < 5 { continue; }
            let name = cells[0].trim_matches('"').to_string();
            let pid: u32 = match cells[1].trim_matches('"').trim().parse() { Ok(pid) => pid, Err(_) => continue };
            if KEEP.contains(&name.to_ascii_lowercase().as_str()) { continue; }
            // "123,456 K" -> megabytes
            let memory = cells[4].trim_matches('"').replace(" K", "").replace(",", "");
            let kb: u64 = memory.trim().parse().unwrap_or(0);
            let mb = kb / 1024;
            // Anything small is not worth a row: the list has to be readable, not complete.
            if mb < 120 { continue; }
            apps.push(serde_json::json!({ "pid": pid, "name": name, "memory_mb": mb }));
        }
    }
    apps.sort_by(|a, b| b["memory_mb"].as_u64().cmp(&a["memory_mb"].as_u64()));
    apps.truncate(40);
    apps
}

/// Ends the processes the player picked in focus mode. Every pid is reported back, so a
/// process the system refused to close is named instead of the whole action failing.
#[tauri::command]
fn background_close(pids: Vec<u32>) -> Vec<serde_json::Value> {
    let mut results: Vec<serde_json::Value> = Vec::new();
    for pid in pids {
        #[cfg(windows)]
        {
            let output = std::process::Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/F"])
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::piped())
                .output();
            let closed = matches!(&output, Ok(out) if out.status.success());
            let reason = match output {
                Ok(out) if out.status.success() => String::new(),
                Ok(out) => String::from_utf8_lossy(&out.stderr).trim().to_string(),
                Err(error) => error.to_string(),
            };
            results.push(serde_json::json!({ "pid": pid, "closed": closed, "reason": reason }));
        }
        #[cfg(not(windows))]
        {
            let closed = std::process::Command::new("kill").args(["-9", &pid.to_string()]).status().map(|s| s.success()).unwrap_or(false);
            results.push(serde_json::json!({ "pid": pid, "closed": closed, "reason": "" }));
        }
    }
    results
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let connection = db::open().expect("AClient could not open its database");
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            connection: Mutex::new(connection),
            presence: Mutex::new(None),
            tray: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            instances_list,
            perf_note,
            instances_root,
            instance_create,
            instance_delete,
            versions_list,
            java_list,
            account_offline,
            account_active,
            microsoft_begin_login,
            instance_launch,
            instance_alive,
            background_apps,
            background_close,
            settings_all,
            settings_set,
            presence_set,
            presence_clear,
            tray_set,
            playtime_stats,
            recent_launches,
            update_check,
            java_check,
            instance_java,
            system_memory,
            crash_latest,
            mod_set_enabled,
            mods_installed,
            mod_updates,
            mod_install,
            backups_list,
            backup_worlds,
            restore_backup,
            server_check,
            instance_repair,
            instance_log,
            downloads_list,
            downloads_open,
        ])
        .setup(|app| {
            // The tray, when the player left it switched on, and the window's close
            // button hiding instead of quitting while it is there.
            let wants_tray = {
                let state = app.state::<AppState>();
                match state.connection.lock() {
                    Ok(connection) => {
                        db::get_setting(&connection, "tray").ok().flatten().as_deref() == Some("1")
                    }
                    Err(_) => false,
                }
            };
            if wants_tray {
                if let Ok(tray) = build_tray(app.handle()) {
                    if let Some(state) = app.try_state::<AppState>() {
                        if let Ok(mut slot) = state.tray.lock() {
                            *slot = Some(tray);
                        }
                    }
                    TRAY_ON.store(true, Ordering::Relaxed);
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let handle = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        if TRAY_ON.load(Ordering::Relaxed) {
                            api.prevent_close();
                            let _ = handle.hide();
                        }
                    }
                });
            }

            // CI opens one screen per run so every screen can be photographed in the
            // packaged build: ACLIENT_SCREEN=Mods sets the hash the front end reads.
            // CI also asks for a self test: the packaged front end calls the real
            // commands and writes what they returned into the Home status line, so
            // the invoke path is proven in the installed app, not just in dev.
            // Only the exact value "1" runs the chain: any other value is a CI
            // photograph of the ordinary screens, with no developer readout.
            if std::env::var("ACLIENT_SELFTEST").as_deref() == Ok("1") {
                // The webview needs a moment before the front end has loaded, so the
                // call is made from a thread against a cloned app handle.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                        let _ = window.eval("window.__aclientSelftest && window.__aclientSelftest()");
                    }
                });
            }
            // CI proves the launch path from the installed app: create an offline
            // account, launch, then read the game's own log back.
            if std::env::var("ACLIENT_LAUNCH_TEST").as_deref() == Ok("1") {
                let handle = app.handle().clone();
                // Which loader this run proves. Fabric unless the job says otherwise.
                let loader = std::env::var("ACLIENT_LAUNCH_LOADER").unwrap_or_else(|_| "fabric".to_string());
                // And at a Minecraft version: the companion mod is built for the versions
                // that have a toolchain, so the run that photographs it asks for one.
                let version = std::env::var("ACLIENT_VERSION").unwrap_or_default();
                // The account the run signs in with, so a film shows the name a person
                // would see rather than the test's own placeholder.
                let account = std::env::var("ACLIENT_ACCOUNT").unwrap_or_else(|_| "Player".to_string());
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                        let _ = window.eval(&format!(
                            "window.__aclientLaunchLoader = {:?}; window.__aclientLaunchVersion = {:?}; window.__aclientAccount = {:?};",
                            loader, version, account
                        ));
                        let _ = window.eval("window.__aclientLaunchTest && window.__aclientLaunchTest()");
                    }
                });
            }
            // CI photographs the account screen holding a named offline account.
            if let Ok(name) = std::env::var("ACLIENT_ACCOUNT") {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(6));
                    if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                        let _ = window.eval(&format!(
                            "window.__aclientSetAccount && window.__aclientSetAccount({:?})",
                            name
                        ));
                    }
                });
            }
            // CI photographs focus mode's screen: the prompt PLAY opens, over his screen.
            if std::env::var("ACLIENT_FOCUS").as_deref() == Ok("1") {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(8));
                    if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                        let _ = window.eval("window.__aclientFocusPrompt && window.__aclientFocusPrompt()");
                    }
                });
            }
            if let Ok(screen) = std::env::var("ACLIENT_SCREEN") {
                if let Some(window) = tauri::Manager::get_webview_window(app, "main") {
                    let _ = window.eval(&format!("location.hash = '#{}'", screen));
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running AClient");
}
