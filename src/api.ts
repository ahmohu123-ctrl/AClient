// The bridge to the Rust side.
//
// In the packaged app every call here goes through Tauri's invoke into a real
// command in src-tauri: the SQLite database, Mojang's manifest, the Java scan, the
// launch itself. In the dev server there is no Rust process, so each call reports
// "not available" and the caller falls back to the dev proxy - the screens look the
// same either way, and nothing pretends a command succeeded when it did not.

import { invoke } from "@tauri-apps/api/core";
import { note } from "./perf";

export type Instance = {
  id: string;
  name: string;
  version: string;
  loader: string;
  loader_version?: string | null;
  created_at?: string;
  last_played?: string | null;
  java_major?: number | null;
  /** Bytes the instance occupies on disk, measured by the Rust side. */
  size_bytes?: number;
};

export type LaunchResult = {
  pid: number;
  java: string;
  version: string;
  /** "fabric 0.16.9" once the loader is laid on top of the vanilla version. */
  loader?: string | null;
  assets_downloaded: number;
  worlds_backed_up?: number;
};

/** True inside the packaged app (or `tauri dev`), false in a plain browser. */
export function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!inTauri()) return null;
  const started = performance.now();
  try {
    const result = await invoke<T>(command, args);
    note(`call ${command}`, performance.now() - started);
    return result;
  } catch (error) {
    // The command exists and refused; the reason belongs on screen, not in a console.
    console.warn(`AClient: ${command} failed`, error);
    return null;
  }
}

/** Same as call, but keeps the error message so the UI can show what went wrong. */
export async function callStrict<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri()) throw new Error("The Rust side is not running (dev server).");
  const started = performance.now();
  try {
    return await invoke<T>(command, args);
  } finally {
    note(`call ${command}`, performance.now() - started);
  }
}

/** A jar in an instance whose project has a newer version on Modrinth. */
export type ModUpdate = {
  file: string;
  name: string;
  instance: string;
  instance_id: string;
  project_id: string;
  latest: string;
};

/** A jar in an instance's mods folder. */
export type InstalledMod = { id: string; file: string; enabled: boolean };

export type CrashReport = {
  file: string;
  happened: string;
  description: string;
  named: string[];
  culprits: string[];
  culprit_files: string[];
  summary: string;
};

export type LaunchSession = {
  id: string;
  instance: string;
  version: string;
  loader: string;
  started_at: string;
  ended_at: string | null;
};

export type Backup = {
  id: string;
  world: string;
  path: string;
  bytes: number;
  created: string;
};

export type ServerCheck = {
  host: string;
  online: boolean;
  players: number;
  max: number;
  version: string;
  matches: boolean;
  message: string;
};

export type RepairReport = {
  version: string;
  removed: boolean;
  assets: number;
  message: string;
};

/** One thing the launcher has fetched: a version, a Java runtime, the shared libraries
 *  and assets, or a mod jar in an instance. Read from the disk, never remembered. */
export type DownloadRow = {
  kind: "version" | "java" | "libraries" | "assets" | "mod";
  name: string;
  detail: string;
  path: string;
  bytes: number;
  modified_ms: number;
};

export const api = {
  instances: () => call<Instance[]>("instances_list"),
  createInstance: (name: string, version: string, loader: string) =>
    callStrict<string>("instance_create", { name, version, loader }),
  deleteInstance: (id: string) => callStrict<void>("instance_delete", { id }),
  versions: () => call<{ versions: { id: string; type: string; releaseTime: string }[] }>("versions_list"),
  /** The folder the installed versions live in, for the Versions screen's footer. */
  instancesRoot: () => call<string>("instances_root"),
  java: () => call<{ path: string; major: number; vendor: string }[]>("java_list"),
  activeAccount: () => call<{ name: string; kind: string } | null>("account_active"),
  offlineAccount: (name: string) => call<{ name: string; kind: string }>("account_offline", { name }),
  // Microsoft sign-in, device-code flow: the launcher asks for a code, he pastes it on
  // Microsoft's page, and the app polls until they confirm. The command exists in the
  // Rust side and refuses with a plain sentence until AClient has its own app
  // registration, which is the one thing we cannot invent.
  microsoftBegin: () => call<{ user_code: string; verification_uri: string; expires_in: number; interval: number }>("microsoft_begin_login"),
  launch: (id: string) => callStrict<LaunchResult>("instance_launch", { id }),
  // PLAY reads RUNNING while this is true, and goes back to PLAY when it is not.
  alive: (pid: number) => call<boolean>("instance_alive", { pid }),
  // Focus mode: what else is holding memory on this machine, and ending the ones the
  // player picks before the game starts.
  backgroundApps: () => call<{ pid: number; name: string; memory_mb: number }[]>("background_apps"),
  closeApps: (pids: number[]) =>
    callStrict<{ pid: number; closed: boolean; reason: string }[]>("background_close", { pids }),

  // The Settings screen's own store: one row per key in the launcher's database,
  // read back by the launch path so a value here is the value the game starts with.
  settings: () => call<Record<string, string>>("settings_all"),
  setSetting: (key: string, value: string) => callStrict<void>("settings_set", { key, value }),

  // Discord presence and AClient's own releases. Both are real calls to real
  // services; the Settings screen shows what each one answered.
  presenceSet: (details: string, stateText: string) =>
    callStrict<string>("presence_set", { details, stateText }),
  presenceClear: () => callStrict<void>("presence_clear"),
  traySet: (on: boolean) => callStrict<void>("tray_set", { on }),
  playtime: () => call<{ seconds: number; sessions: number; longest: number }>("playtime_stats"),
  recentLaunches: (limit: number) => call<LaunchSession[]>("recent_launches", { limit }),
  updateCheck: () => call<{ version: string; url: string } | null>("update_check"),
  javaCheck: (path: string) => callStrict<string>("java_check", { path }),
  // The runtime an instance will really start with, and why: pinned in Settings,
  // on this machine, or not there yet.
  instanceJava: (id: string) => call<{
    found: boolean; pinned: boolean; required: number | null;
    path?: string; version?: string; major?: number; source?: string; note?: string;
  }>("instance_java", { id }),
  // Total memory on this machine, in megabytes, or null when it cannot be read.
  systemMemory: () => call<number | null>("system_memory"),

  // The four features. Each one works on the instance's real files or a real server,
  // and returns what it found, so the screens can say it plainly.
  crashLatest: (id: string) => call<CrashReport | null>("crash_latest", { id }),
  installMod: (id: string, project: string) =>
    callStrict<string>("mod_install", { id, project }),
  setModEnabled: (id: string, file: string, enabled: boolean) =>
    callStrict<string>("mod_set_enabled", { id, file, enabled }),
  /** The jars actually in the instance's mods folder, disabled ones included. */
  installedMods: (id: string) => call<InstalledMod[]>("mods_installed", { id }),
  modUpdates: () => call<ModUpdate[]>("mod_updates"),
  backups: (id: string) => call<Backup[]>("backups_list", { id }),
  backupWorlds: (id: string) => callStrict<Backup[]>("backup_worlds", { id }),
  restoreBackup: (id: string, backup: string) =>
    callStrict<string>("restore_backup", { id, backup }),
  serverCheck: (host: string, version: string) =>
    callStrict<ServerCheck>("server_check", { host, version }),
  repair: (version: string) => callStrict<RepairReport>("instance_repair", { version }),
  log: (id: string, lines: number) => callStrict<string>("instance_log", { id, lines }),

  // What the launcher has fetched onto this machine, and where: the Downloads screen's
  // only source. Rows are files that are really there, newest first.
  downloads: () => call<{ root: string; rows: DownloadRow[] }>("downloads_list"),
  openDownload: (path: string) => callStrict<void>("downloads_open", { path }),
};
