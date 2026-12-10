#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod config;
mod health;
mod ui_shell;

use config::{
    build_room_url, load_config, normalize_server_url, sanitize_room_id, save_config, AppConfig,
    DEFAULT_LIVE_SERVER_URL,
};
use health::{probe_server_health, HealthResult};
use muda::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use serde::Deserialize;
use std::sync::{Arc, Mutex};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::WindowBuilder,
};
use wry::{http::Response, WebViewBuilder};

#[derive(Debug)]
enum UserEvent {
    OpenSettings(Option<String>),
    ReloadRoom,
    ResetDefaultServer,
    HealthChecked(HealthResult),
    SaveAndLaunch { server_url: String, room_id: String },
    Quit,
}

#[derive(Debug, Deserialize)]
struct IpcMessage {
    action: String,
    server_url: Option<String>,
    room_id: Option<String>,
}

const INIT_SHORTCUT_JS: &str = r#"
window.addEventListener('keydown', function(ev) {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === ',') {
    ev.preventDefault();
    if (window.ipc && typeof window.ipc.postMessage === 'function') {
      window.ipc.postMessage(JSON.stringify({ action: 'open_settings' }));
    }
  }
});
"#;

fn main() {
    let initial_config = load_config();
    let shared_config = Arc::new(Mutex::new(initial_config.clone()));

    let initial_health = probe_server_health(&initial_config.server_url);
    let initial_url = if initial_health.ok {
        build_room_url(&initial_config.server_url, &initial_config.last_room_id)
    } else {
        "watchroom://localhost/settings?offline=1".to_string()
    };
    let boot_notice = if initial_health.ok {
        None
    } else {
        Some(format!(
            "Could not reach {} ({}). Update your server URL or retry.",
            initial_config.server_url, initial_health.message
        ))
    };
    let shared_notice = Arc::new(Mutex::new(boot_notice));

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy: EventLoopProxy<UserEvent> = event_loop.create_proxy();

    let window = WindowBuilder::new()
        .with_title("WatchRoom")
        .with_inner_size(LogicalSize::new(1360.0, 860.0))
        .with_min_inner_size(LogicalSize::new(760.0, 560.0))
        .build(&event_loop)
        .expect("Failed to create WatchRoom window");

    // Native OS Menu Bar (Windows & Linux)
    let menu = Menu::new();
    let app_submenu = Submenu::new("WatchRoom", true);
    let item_reload = MenuItem::new("Reload Room", true, None);
    let item_settings = MenuItem::new("Server & Room Settings... (Ctrl+,)", true, None);
    let item_reset = MenuItem::new("Reset to Default Live Server", true, None);
    let item_quit = MenuItem::new("Quit WatchRoom", true, None);

    let id_reload = item_reload.id().clone();
    let id_settings = item_settings.id().clone();
    let id_reset = item_reset.id().clone();
    let id_quit = item_quit.id().clone();

    let _ = app_submenu.append_items(&[
        &item_reload,
        &item_settings,
        &item_reset,
        &PredefinedMenuItem::separator(),
        &item_quit,
    ]);
    let _ = menu.append(&app_submenu);

    #[cfg(target_os = "windows")]
    {
        use tao::platform::windows::WindowExtWindows;
        unsafe {
            let _ = menu.init_for_hwnd(window.hwnd() as _);
        }
    }

    #[cfg(target_os = "linux")]
    {
        use tao::platform::unix::WindowExtUnix;
        let _ = menu.init_for_gtk_window(window.gtk_window(), window.default_vbox());
    }

    let menu_proxy = proxy.clone();
    MenuEvent::set_event_handler(Some(move |event: MenuEvent| {
        if event.id == id_reload {
            let _ = menu_proxy.send_event(UserEvent::ReloadRoom);
        } else if event.id == id_settings {
            let _ = menu_proxy.send_event(UserEvent::OpenSettings(None));
        } else if event.id == id_reset {
            let _ = menu_proxy.send_event(UserEvent::ResetDefaultServer);
        } else if event.id == id_quit {
            let _ = menu_proxy.send_event(UserEvent::Quit);
        }
    }));

    let protocol_config = Arc::clone(&shared_config);
    let protocol_notice = Arc::clone(&shared_notice);
    let ipc_proxy = proxy.clone();

    let builder = WebViewBuilder::new()
        .with_autoplay(true)
        .with_initialization_script(INIT_SHORTCUT_JS)
        .with_custom_protocol("watchroom".into(), move |_webview_id, _request| {
            let cfg = protocol_config
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            let notice = protocol_notice.lock().ok().and_then(|g| g.clone());
            let html = ui_shell::render_settings_page(&cfg, notice.as_deref());
            Response::builder()
                .header("Content-Type", "text/html; charset=utf-8")
                .body(std::borrow::Cow::Owned(html.into_bytes()))
                .unwrap()
        })
        .with_ipc_handler(move |request| {
            let Ok(msg) = serde_json::from_str::<IpcMessage>(request.body()) else {
                return;
            };
            match msg.action.as_str() {
                "open_settings" => {
                    let _ = ipc_proxy.send_event(UserEvent::OpenSettings(None));
                }
                "test_health" => {
                    let target = msg.server_url.unwrap_or_default();
                    let bg_proxy = ipc_proxy.clone();
                    std::thread::spawn(move || {
                        let result = probe_server_health(&target);
                        let _ = bg_proxy.send_event(UserEvent::HealthChecked(result));
                    });
                }
                "reset_default" => {
                    let _ = ipc_proxy.send_event(UserEvent::ResetDefaultServer);
                }
                "save_and_launch" => {
                    let server_url = msg.server_url.unwrap_or_default();
                    let room_id = msg.room_id.unwrap_or_default();
                    let _ = ipc_proxy.send_event(UserEvent::SaveAndLaunch {
                        server_url,
                        room_id,
                    });
                }
                _ => {}
            }
        })
        .with_url(&initial_url);

    #[cfg(not(target_os = "linux"))]
    let webview = builder
        .build(&window)
        .expect("Failed to initialize WatchRoom WebView");

    #[cfg(target_os = "linux")]
    let webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window
            .default_vbox()
            .expect("Expected GTK vbox container on Linux");
        builder
            .build_gtk(vbox)
            .expect("Failed to initialize WatchRoom WebView on Linux")
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(user_event) => match user_event {
                UserEvent::OpenSettings(notice) => {
                    if let Ok(mut guard) = shared_notice.lock() {
                        *guard = notice;
                    }
                    let _ = webview.load_url("watchroom://localhost/settings");
                }
                UserEvent::ReloadRoom => {
                    if let Ok(cfg) = shared_config.lock() {
                        let target = build_room_url(&cfg.server_url, &cfg.last_room_id);
                        let _ = webview.load_url(&target);
                    }
                }
                UserEvent::ResetDefaultServer => {
                    let next_cfg = AppConfig {
                        server_url: DEFAULT_LIVE_SERVER_URL.to_string(),
                        last_room_id: shared_config
                            .lock()
                            .map(|c| c.last_room_id.clone())
                            .unwrap_or_else(|_| "main-lounge".to_string()),
                    };
                    let _ = save_config(&next_cfg);
                    if let Ok(mut guard) = shared_config.lock() {
                        *guard = next_cfg.clone();
                    }
                    let target = build_room_url(&next_cfg.server_url, &next_cfg.last_room_id);
                    let _ = webview.load_url(&target);
                }
                UserEvent::HealthChecked(res) => {
                    if let Ok(json) = serde_json::to_string(&res) {
                        let script = format!("window.__wrHealthResult && window.__wrHealthResult({json});");
                        let _ = webview.evaluate_script(&script);
                    }
                }
                UserEvent::SaveAndLaunch { server_url, room_id } => {
                    if let Some(normalized) = normalize_server_url(&server_url) {
                        let next_cfg = AppConfig {
                            server_url: normalized,
                            last_room_id: sanitize_room_id(&room_id),
                        };
                        let _ = save_config(&next_cfg);
                        if let Ok(mut guard) = shared_config.lock() {
                            *guard = next_cfg.clone();
                        }
                        if let Ok(mut guard) = shared_notice.lock() {
                            *guard = None;
                        }
                        let target = build_room_url(&next_cfg.server_url, &next_cfg.last_room_id);
                        let _ = webview.load_url(&target);
                    } else {
                        let invalid = HealthResult {
                            ok: false,
                            latency_ms: 0,
                            normalized_url: server_url,
                            message: "Enter a valid http:// or https:// WatchRoom server URL."
                                .to_string(),
                        };
                        if let Ok(json) = serde_json::to_string(&invalid) {
                            let script = format!(
                                "window.__wrHealthResult && window.__wrHealthResult({json});"
                            );
                            let _ = webview.evaluate_script(&script);
                        }
                    }
                }
                UserEvent::Quit => {
                    *control_flow = ControlFlow::Exit;
                }
            },
            _ => {}
        }
    });
}
