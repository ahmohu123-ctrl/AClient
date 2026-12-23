//! Accounts.
//!
//! Offline accounts work end to end today. The Microsoft chain is written in full
//! against a placeholder client id: the day AClient has its own app registration it
//! is one constant and one test, not a rewrite.
//!
//! Tokens never touch SQLite. They go to the operating system's credential store
//! (Windows Credential Manager, macOS Keychain, libsecret), which is the one thing
//! this does differently from the Modrinth App and the reason a copied database
//! contains no credential.

use crate::db::Account;
use crate::{launch, Error, Result};
use serde::Deserialize;

/// Placeholder until AClient has its own Azure app registration. Nothing ships
/// using this value; it exists so the whole chain is written and testable.
pub const MICROSOFT_CLIENT_ID: &str = "PLACEHOLDER-CLIENT-ID";

const DEVICE_CODE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBOX_LIVE_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_LOGIN_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";

const SERVICE: &str = "com.aclient.launcher";
const KEY_ACCESS: &str = "microsoft-access-token";
const KEY_REFRESH: &str = "microsoft-refresh-token";

#[derive(Debug, Clone, Deserialize)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Clone, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
}

#[derive(Debug, Clone)]
pub struct MicrosoftProfile {
    pub id: String,
    pub name: String,
}

fn http() -> Result<reqwest::blocking::Client> {
    Ok(reqwest::blocking::Client::builder()
        .user_agent("AClient/0.1 (launcher)")
        .build()?)
}

/// Step 1: ask Microsoft for a device code the player types into the browser.
pub fn begin_device_login() -> Result<DeviceCode> {
    if MICROSOFT_CLIENT_ID.starts_with("PLACEHOLDER") {
        return Err(Error::msg(
            "Microsoft sign-in needs AClient's own Azure app registration first. \
             Offline accounts work today.",
        ));
    }
    let client = http()?;
    let response: DeviceCode = client
        .post(DEVICE_CODE_URL)
        .form(&[("client_id", MICROSOFT_CLIENT_ID), ("scope", "XboxLive.signin offline_access")])
        .send()?
        .error_for_status()?
        .json()?;
    Ok(response)
}

/// Step 2: poll until the player has approved the code.
pub fn complete_device_login(device_code: &DeviceCode) -> Result<TokenResponse> {
    let client = http()?;
    loop {
        std::thread::sleep(std::time::Duration::from_secs(device_code.interval.max(5)));
        let response = client
            .post(TOKEN_URL)
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("client_id", MICROSOFT_CLIENT_ID),
                ("device_code", device_code.device_code.as_str()),
            ])
            .send()?;

        if response.status().is_success() {
            return Ok(response.json()?);
        }
        let body: serde_json::Value = response.json()?;
        match body.get("error").and_then(|value| value.as_str()) {
            Some("authorization_pending") => continue,
            Some("slow_down") => continue,
            Some(other) => return Err(Error::msg(format!("Microsoft sign-in failed: {other}"))),
            None => return Err(Error::msg("Microsoft sign-in failed")),
        }
    }
}

/// Step 3: trade the Microsoft token for an Xbox Live token, then XSTS, then a
/// Minecraft token, then the player's profile - the same chain every launcher runs.
pub fn exchange_for_minecraft(access_token: &str) -> Result<(String, MicrosoftProfile)> {
    let client = http()?;

    let xbox: serde_json::Value = client
        .post(XBOX_LIVE_URL)
        .json(&serde_json::json!({
            "Properties": { "AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com", "RpsTicket": format!("d={access_token}") },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        }))
        .send()?
        .error_for_status()?
        .json()?;

    let xbox_token = xbox["Token"].as_str().ok_or_else(|| Error::msg("no Xbox token"))?.to_string();
    let user_hash = xbox["DisplayClaims"]["xui"][0]["uhs"]
        .as_str()
        .ok_or_else(|| Error::msg("no user hash"))?
        .to_string();

    let xsts: serde_json::Value = client
        .post(XSTS_URL)
        .json(&serde_json::json!({
            "Properties": { "SandboxId": "RETAIL", "UserTokens": [xbox_token] },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        }))
        .send()?
        .error_for_status()?
        .json()?;
    let xsts_token = xsts["Token"].as_str().ok_or_else(|| Error::msg("no XSTS token"))?.to_string();

    let minecraft: serde_json::Value = client
        .post(MC_LOGIN_URL)
        .json(&serde_json::json!({ "identityToken": format!("XBL3.0 x={user_hash};{xsts_token}") }))
        .send()?
        .error_for_status()?
        .json()?;
    let minecraft_token = minecraft["access_token"]
        .as_str()
        .ok_or_else(|| Error::msg("no Minecraft token"))?
        .to_string();

    let profile: serde_json::Value = client
        .get(MC_PROFILE_URL)
        .bearer_auth(&minecraft_token)
        .send()?
        .error_for_status()?
        .json()?;

    Ok((
        minecraft_token,
        MicrosoftProfile {
            id: profile["id"].as_str().unwrap_or_default().to_string(),
            name: profile["name"].as_str().unwrap_or_default().to_string(),
        },
    ))
}

pub fn store_tokens(access: &str, refresh: Option<&str>) -> Result<()> {
    let entry = keyring::Entry::new(SERVICE, KEY_ACCESS).map_err(|error| Error::msg(error.to_string()))?;
    entry.set_password(access).map_err(|error| Error::msg(error.to_string()))?;
    if let Some(refresh) = refresh {
        let entry = keyring::Entry::new(SERVICE, KEY_REFRESH).map_err(|error| Error::msg(error.to_string()))?;
        entry.set_password(refresh).map_err(|error| Error::msg(error.to_string()))?;
    }
    Ok(())
}

pub fn load_access_token() -> Result<Option<String>> {
    let entry = keyring::Entry::new(SERVICE, KEY_ACCESS).map_err(|error| Error::msg(error.to_string()))?;
    match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(Error::msg(error.to_string())),
    }
}

pub fn clear_tokens() -> Result<()> {
    for key in [KEY_ACCESS, KEY_REFRESH] {
        if let Ok(entry) = keyring::Entry::new(SERVICE, key) {
            let _ = entry.delete_credential();
        }
    }
    Ok(())
}

/// An offline account: a name and the UUID Java derives from it. No network, no
/// credential, works on any version.
pub fn offline_account(name: &str) -> Account {
    Account {
        id: format!("offline:{name}"),
        name: name.to_string(),
        kind: "offline".to_string(),
        uuid: launch::offline_uuid(name),
        expires_at: None,
    }
}
