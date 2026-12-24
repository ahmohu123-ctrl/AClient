//! AClient's own releases, from the GitHub releases endpoint.
//!
//! There is no release channel yet, so the honest answer today is "nothing newer":
//! GitHub answers 404 for a repository with no releases, and that is reported as
//! an empty result rather than as a failure.

use crate::Error;

pub struct Release {
    pub version: String,
    pub url: String,
}

/// The newest published release, or None when the repository has none.
pub fn latest() -> Result<Option<Release>, Error> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("AClient")
        .timeout(std::time::Duration::from_secs(12))
        .build()?;
    let response = client
        .get("https://api.github.com/repos/ahmohu123-ctrl/AClient/releases/latest")
        .send()?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let body: serde_json::Value = response.json()?;
    let version = body
        .get("tag_name")
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string();
    if version.is_empty() {
        return Ok(None);
    }
    Ok(Some(Release {
        version,
        url: body
            .get("html_url")
            .and_then(|value| value.as_str())
            .unwrap_or("")
            .to_string(),
    }))
}
