use crate::config::normalize_server_url;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Debug, Deserialize)]
struct HealthPayload {
    ok: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HealthResult {
    pub ok: bool,
    pub latency_ms: u64,
    pub normalized_url: String,
    pub message: String,
}

pub fn probe_server_health(raw_url: &str) -> HealthResult {
    let Some(normalized) = normalize_server_url(raw_url) else {
        return HealthResult {
            ok: false,
            latency_ms: 0,
            normalized_url: raw_url.trim().to_string(),
            message: "Enter a valid http:// or https:// WatchRoom server URL.".to_string(),
        };
    };

    let endpoint = format!("{normalized}/api/health");
    let client = match reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return HealthResult {
                ok: false,
                latency_ms: 0,
                normalized_url: normalized,
                message: format!("HTTP client error: {err}"),
            };
        }
    };

    let started = Instant::now();
    match client.get(&endpoint).send() {
        Ok(resp) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            if !resp.status().is_success() {
                return HealthResult {
                    ok: false,
                    latency_ms,
                    normalized_url: normalized,
                    message: format!("Server returned HTTP {}", resp.status().as_u16()),
                };
            }
            match resp.json::<HealthPayload>() {
                Ok(body) if body.ok => HealthResult {
                    ok: true,
                    latency_ms,
                    normalized_url: normalized,
                    message: format!("Connected cleanly ({latency_ms} ms)"),
                },
                Ok(_) => HealthResult {
                    ok: false,
                    latency_ms,
                    normalized_url: normalized,
                    message: "Server health check reported not ready.".to_string(),
                },
                Err(err) => HealthResult {
                    ok: false,
                    latency_ms,
                    normalized_url: normalized,
                    message: format!("Invalid health JSON response: {err}"),
                },
            }
        }
        Err(err) => HealthResult {
            ok: false,
            latency_ms: 0,
            normalized_url: normalized,
            message: format!("Unable to reach server: {err}"),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_url_without_network() {
        let res = probe_server_health("not a valid url :::");
        assert!(!res.ok);
    }
}
