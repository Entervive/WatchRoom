use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use url::Url;

pub const DEFAULT_LIVE_SERVER_URL: &str =
    "https://ais-pre-shdcheimyb32nkimksrpj7-946489157756.europe-west2.run.app";
pub const DEFAULT_ROOM_ID: &str = "main-lounge";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppConfig {
    pub server_url: String,
    pub last_room_id: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server_url: DEFAULT_LIVE_SERVER_URL.to_string(),
            last_room_id: DEFAULT_ROOM_ID.to_string(),
        }
    }
}

pub fn normalize_server_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    let with_scheme = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };

    let mut parsed = Url::parse(&with_scheme).ok()?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    if parsed.host_str()?.is_empty() {
        return None;
    }

    parsed.set_query(None);
    parsed.set_fragment(None);
    let mut out = parsed.to_string();
    while out.ends_with('/') {
        out.pop();
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

pub fn sanitize_room_id(raw: &str) -> String {
    let lowered = raw.trim().to_ascii_lowercase();
    let mut out = String::new();
    let mut prev_dash = false;

    for ch in lowered.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }

    while out.ends_with('-') {
        out.pop();
    }

    if out.len() > 32 {
        out.truncate(32);
        while out.ends_with('-') {
            out.pop();
        }
    }

    if out.len() >= 2 {
        out
    } else {
        DEFAULT_ROOM_ID.to_string()
    }
}

pub fn build_room_url(server_url: &str, room_id: &str) -> String {
    let base = normalize_server_url(server_url)
        .unwrap_or_else(|| DEFAULT_LIVE_SERVER_URL.to_string());
    let slug = sanitize_room_id(room_id);
    format!("{base}/?room={slug}")
}

pub fn config_file_path() -> Option<PathBuf> {
    dirs::config_dir().map(|dir| dir.join("watchroom").join("config.json"))
}

pub fn load_config() -> AppConfig {
    let Some(path) = config_file_path() else {
        return AppConfig::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return AppConfig::default();
    };
    let Ok(parsed) = serde_json::from_str::<AppConfig>(&raw) else {
        return AppConfig::default();
    };
    AppConfig {
        server_url: normalize_server_url(&parsed.server_url)
            .unwrap_or_else(|| DEFAULT_LIVE_SERVER_URL.to_string()),
        last_room_id: sanitize_room_id(&parsed.last_room_id),
    }
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_file_path().ok_or_else(|| "Unable to resolve config directory.".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating config directory: {e}"))?;
    }
    let normalized = AppConfig {
        server_url: normalize_server_url(&cfg.server_url)
            .ok_or_else(|| "Invalid server URL.".to_string())?,
        last_room_id: sanitize_room_id(&cfg.last_room_id),
    };
    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| format!("Failed encoding config: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed writing config: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_server_urls() {
        assert_eq!(
            normalize_server_url("https://watchroom.example.com/"),
            Some("https://watchroom.example.com".to_string())
        );
        assert_eq!(
            normalize_server_url("http://localhost:3000/"),
            Some("http://localhost:3000".to_string())
        );
        assert_eq!(
            normalize_server_url("watchroom.example.com"),
            Some("https://watchroom.example.com".to_string())
        );
        assert_eq!(normalize_server_url("ftp://watchroom.example.com"), None);
        assert_eq!(normalize_server_url("   "), None);
    }

    #[test]
    fn sanitizes_room_ids_and_builds_urls() {
        assert_eq!(sanitize_room_id(" Movie Night !! "), "movie-night");
        assert_eq!(sanitize_room_id("a"), "main-lounge");
        assert_eq!(
            build_room_url("https://watchroom.example.com/", "Friday Film"),
            "https://watchroom.example.com/?room=friday-film"
        );
    }
}
