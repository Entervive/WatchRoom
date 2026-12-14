use crate::config::{AppConfig, DEFAULT_LIVE_SERVER_URL};

pub fn render_boot_page(cfg: &AppConfig) -> String {
    format!(
        r##"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WatchRoom — Connecting</title>
  <style>
    :root {{ color-scheme: dark; }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0B0D10;
      color: #F1F5F9;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }}
    .panel {{
      width: 100%;
      max-width: 440px;
      background: #13161C;
      border: 1px solid #222731;
      border-radius: 14px;
      padding: 28px 24px;
      text-align: center;
    }}
    .spinner {{
      width: 34px;
      height: 34px;
      margin: 0 auto 16px;
      border-radius: 999px;
      border: 3px solid #222731;
      border-top-color: #E11D48;
      animation: spin 0.8s linear infinite;
    }}
    @keyframes spin {{
      to {{ transform: rotate(360deg); }}
    }}
    h1 {{
      margin: 0 0 8px;
      font-size: 19px;
      font-weight: 700;
      color: #FFFFFF;
    }}
    p {{
      margin: 0 0 18px;
      font-size: 13px;
      color: #9BA3B0;
      word-break: break-all;
      line-height: 1.5;
    }}
    button {{
      height: 36px;
      border-radius: 8px;
      border: 1px solid #262C37;
      background: #191D25;
      color: #F1F5F9;
      padding: 0 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }}
    button:hover {{ background: #222834; }}
  </style>
</head>
<body>
  <main class="panel">
    <div class="spinner" aria-hidden="true"></div>
    <h1>Connecting to WatchRoom</h1>
    <p>{server_url} · #{room_id}</p>
    <button type="button" onclick="openSettings()">Server &amp; Room Settings</button>
  </main>
  <script>
    function openSettings() {{
      if (window.ipc && typeof window.ipc.postMessage === "function") {{
        window.ipc.postMessage(JSON.stringify({{ action: "open_settings" }}));
      }}
    }}
  </script>
</body>
</html>"##,
        server_url = escape_html(&cfg.server_url),
        room_id = escape_html(&cfg.last_room_id),
    )
}

pub fn render_settings_page(cfg: &AppConfig, initial_notice: Option<&str>) -> String {
    let notice_html = match initial_notice {
        Some(msg) if !msg.trim().is_empty() => format!(
            "<div class=\"notice\" role=\"status\">{}</div>",
            escape_html(msg)
        ),
        _ => String::new(),
    };

    format!(
        r##"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WatchRoom Desktop — Server &amp; Room Settings</title>
  <style>
    :root {{
      color-scheme: dark;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0B0D10;
      color: #F1F5F9;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }}
    .card {{
      width: 100%;
      max-width: 520px;
      background: #13161C;
      border: 1px solid #222731;
      border-radius: 14px;
      padding: 24px;
    }}
    h1 {{
      margin: 0 0 6px;
      font-size: 20px;
      font-weight: 700;
      color: #FFFFFF;
    }}
    p.sub {{
      margin: 0 0 18px;
      font-size: 13px;
      line-height: 1.5;
      color: #9BA3B0;
    }}
    .notice {{
      margin-bottom: 16px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid rgba(251, 191, 36, 0.35);
      background: rgba(251, 191, 36, 0.08);
      color: #FBBF24;
      font-size: 12px;
      line-height: 1.45;
    }}
    label {{
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #CBD5E1;
      margin-bottom: 6px;
    }}
    input {{
      width: 100%;
      height: 42px;
      border-radius: 8px;
      border: 1px solid #262C37;
      background: #0F1217;
      color: #F1F5F9;
      padding: 0 12px;
      font-size: 13px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      margin-bottom: 14px;
      outline: none;
    }}
    input:focus {{
      border-color: #E11D48;
    }}
    .status {{
      min-height: 18px;
      font-size: 12px;
      margin-bottom: 14px;
      color: #9BA3B0;
    }}
    .status.ok {{ color: #34D399; }}
    .status.err {{ color: #FB7185; }}
    .actions {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: space-between;
      align-items: center;
      margin-top: 6px;
    }}
    .left-actions, .right-actions {{
      display: flex;
      gap: 8px;
      align-items: center;
    }}
    button {{
      height: 38px;
      border-radius: 8px;
      border: 1px solid #262C37;
      background: #191D25;
      color: #F1F5F9;
      padding: 0 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }}
    button:hover {{ background: #222834; }}
    button.primary {{
      background: #E11D48;
      border-color: #E11D48;
      color: #FFFFFF;
    }}
    button.primary:hover {{ background: #BE123C; }}
    button.ghost {{
      background: transparent;
      border-color: transparent;
      color: #9BA3B0;
      padding: 0 10px;
    }}
    button.ghost:hover {{ color: #FFFFFF; background: #191D25; }}
  </style>
</head>
<body>
  <main class="card">
    <h1>WatchRoom Server Settings</h1>
    <p class="sub">
      Defaults to your live WatchRoom server URL. Enter a custom server URL or switch rooms below.
    </p>
    {notice_html}

    <label for="serverUrl">WatchRoom Server URL</label>
    <input id="serverUrl" type="url" value="{server_url}" placeholder="https://..." />

    <label for="roomId">Room Slug</label>
    <input id="roomId" type="text" value="{room_id}" placeholder="main-lounge" />

    <div id="statusText" class="status"></div>

    <div class="actions">
      <div class="left-actions">
        <button type="button" onclick="testHealth()">Test Health</button>
        <button type="button" class="ghost" onclick="resetDefault()">Reset Default</button>
      </div>
      <div class="right-actions">
        <button type="button" class="primary" onclick="saveAndLaunch()">Save &amp; Launch</button>
      </div>
    </div>
  </main>

  <script>
    var DEFAULT_URL = "{default_url}";
    function postIpc(payload) {{
      if (window.ipc && typeof window.ipc.postMessage === "function") {{
        window.ipc.postMessage(JSON.stringify(payload));
      }}
    }}
    function testHealth() {{
      var url = document.getElementById("serverUrl").value;
      var el = document.getElementById("statusText");
      el.className = "status";
      el.textContent = "Checking /api/health...";
      postIpc({{ action: "test_health", server_url: url }});
    }}
    function resetDefault() {{
      document.getElementById("serverUrl").value = DEFAULT_URL;
      var el = document.getElementById("statusText");
      el.className = "status ok";
      el.textContent = "Restored default live server URL.";
      postIpc({{ action: "reset_default" }});
    }}
    function saveAndLaunch() {{
      var url = document.getElementById("serverUrl").value;
      var room = document.getElementById("roomId").value;
      postIpc({{ action: "save_and_launch", server_url: url, room_id: room }});
    }}
    window.__wrHealthResult = function(res) {{
      var el = document.getElementById("statusText");
      el.className = res.ok ? "status ok" : "status err";
      el.textContent = res.message;
    }};
  </script>
</body>
</html>"##,
        notice_html = notice_html,
        server_url = escape_html(&cfg.server_url),
        room_id = escape_html(&cfg.last_room_id),
        default_url = escape_html(DEFAULT_LIVE_SERVER_URL),
    )
}

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
