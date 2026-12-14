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
use std::borrow::Cow;
use std::sync::{Arc, Mutex};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::{Icon, WindowBuilder},
};
use wry::{http::Response, WebViewBuilder};

#[derive(Debug)]
enum UserEvent {
    BootHealthChecked(HealthResult),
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

#[cfg(target_os = "linux")]
fn configure_linux_runtime() {
    // Prevent common WebKitGTK 2.42+ DMA-BUF / GBM Wayland Error 71 & EGL startup crashes.
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    if std::path::Path::new("/dev/nvidia0").exists()
        && std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none()
    {
        std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
    }
    if std::env::var_os("DISPLAY").is_none() && std::env::var_os("WAYLAND_DISPLAY").is_none() {
        eprintln!(
            "WatchRoom Desktop error: neither DISPLAY nor WAYLAND_DISPLAY is set. Please launch inside an X11 or Wayland desktop session."
        );
        std::process::exit(1);
    }
}

fn load_app_icon() -> Option<Icon> {
    const ICON_BYTES: &[u8] = include_bytes!("../assets/icon.png");
    let mut decoder = png::Decoder::new(std::io::Cursor::new(ICON_BYTES));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().ok()?;
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut buf).ok()?;
    if info.color_type != png::ColorType::Rgba {
        return None;
    }
    buf.truncate(info.buffer_size());
    Icon::from_rgba(buf, info.width, info.height).ok()
}

fn main() {
    #[cfg(target_os = "linux")]
    configure_linux_runtime();

    let initial_config = load_config();
    let boot_server_url = initial_config.server_url.clone();
    let shared_config = Arc::new(Mutex::new(initial_config));
    let shared_notice = Arc::new(Mutex::new(None::<String>));

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy: EventLoopProxy<UserEvent> = event_loop.create_proxy();

    let window = WindowBuilder::new()
        .with_title("WatchRoom")
        .with_window_icon(load_app_icon())
        .with_inner_size(LogicalSize::new(1360.0, 860.0))
        .with_min_inner_size(LogicalSize::new(760.0, 560.0))
        .build(&event_loop)
        .unwrap_or_else(|err| {
            eprintln!("Failed to create WatchRoom window: {err}");
            std::process::exit(1);
        });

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
        if let Err(err) = menu.init_for_gtk_window(window.gtk_window(), window.default_vbox()) {
            eprintln!("WatchRoom warning: failed to attach GTK menu bar: {err}");
        }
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
        .with_custom_protocol("watchroom".into(), move |_webview_id, request| {
            let cfg = protocol_config
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            let path = request.uri().path();
            let html = if path == "/boot" {
                ui_shell::render_boot_page(&cfg)
            } else {
                let notice = protocol_notice.lock().ok().and_then(|g| g.clone());
                ui_shell::render_settings_page(&cfg, notice.as_deref())
            };
            Response::builder()
                .header("Content-Type", "text/html; charset=utf-8")
                .body(Cow::Owned(html.into_bytes()))
                .unwrap_or_else(|_| Response::new(Cow::Owned(Vec::new())))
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
        .with_url("watchroom://localhost/boot");

    #[cfg(not(target_os = "linux"))]
    let webview = builder.build(&window).unwrap_or_else(|err| {
        eprintln!("Failed to initialize WatchRoom WebView: {err}");
        std::process::exit(1);
    });

    #[cfg(target_os = "linux")]
    let webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window
            .default_vbox()
            .expect("Expected GTK vbox container on Linux");
        builder.build_gtk(vbox).unwrap_or_else(|err| {
            eprintln!("Failed to initialize WatchRoom WebView on Linux: {err}");
            std::process::exit(1);
        })
    };

    // Probe initial server health off the UI thread so the desktop window renders immediately.
    let boot_proxy = proxy.clone();
    std::thread::spawn(move || {
        let result = probe_server_health(&boot_server_url);
        let _ = boot_proxy.send_event(UserEvent::BootHealthChecked(result));
    });

    let mut boot_pending = true;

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
                UserEvent::BootHealthChecked(res) => {
                    if !boot_pending {
                        return;
                    }
                    boot_pending = false;
                    if res.ok {
                        if let Ok(cfg) = shared_config.lock() {
                            let target = build_room_url(&cfg.server_url, &cfg.last_room_id);
                            let _ = webview.load_url(&target);
                        }
                    } else {
                        let notice = format!(
                            "Could not reach {} ({}). Update your server URL or retry.",
                            res.normalized_url, res.message
                        );
                        if let Ok(mut guard) = shared_notice.lock() {
                            *guard = Some(notice);
                        }
                        let _ = webview.load_url("watchroom://localhost/settings?offline=1");
                    }
                }
                UserEvent::OpenSettings(notice) => {
                    boot_pending = false;
                    if let Ok(mut guard) = shared_notice.lock() {
                        *guard = notice;
                    }
                    let _ = webview.load_url("watchroom://localhost/settings");
                }
                UserEvent::ReloadRoom => {
                    boot_pending = false;
                    if let Ok(cfg) = shared_config.lock() {
                        let target = build_room_url(&cfg.server_url, &cfg.last_room_id);
                        let _ = webview.load_url(&target);
                    }
                }
                UserEvent::ResetDefaultServer => {
                    boot_pending = false;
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
                        let script =
                            format!("window.__wrHealthResult && window.__wrHealthResult({json});");
                        let _ = webview.evaluate_script(&script);
                    }
                }
                UserEvent::SaveAndLaunch { server_url, room_id } => {
                    boot_pending = false;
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
