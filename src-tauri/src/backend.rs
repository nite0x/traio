use std::net::{SocketAddr, TcpStream};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::async_runtime::Receiver;
use tauri::AppHandle;
use tauri::Manager;
use tauri_plugin_shell::process::{CommandChild, CommandEvent, TerminatedPayload};
use tauri_plugin_shell::ShellExt;

const DEV_SERVER_PORT: u16 = 38181;
const PROD_GATEWAY_PORT: u16 = 5780;
const DEV_GATEWAY_PORT: u16 = 5680;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);
const STARTUP_OUTPUT_LIMIT: usize = 16 * 1024;

pub struct BackendChild(pub Mutex<Option<CommandChild>>);
pub struct BackendOwned(pub Mutex<bool>);
pub struct BackendApiToken(pub Mutex<String>);
pub struct BackendApiBase(pub Mutex<String>);

pub struct BackendConnection {
    pub api_base: String,
    pub api_token: String,
}

pub fn ensure_started(app: &AppHandle) -> Result<BackendConnection, String> {
    let runtime_dir = runtime_dir();
    if let Ok(api_base) = read_api_base(&runtime_dir) {
        if server_healthy(&api_base) {
            return Ok(BackendConnection {
                api_base,
                api_token: read_api_token(&runtime_dir)?,
            });
        }
    }

    std::fs::create_dir_all(&runtime_dir).map_err(|e| e.to_string())?;
    let gateway_port = gateway_port();

    let mut sidecar = app
        .shell()
        .sidecar("traio-server")
        .map_err(|e| format!("resolve traio-server sidecar: {e}"))?
        .env("TRAIO_RUNTIME_DIR", &runtime_dir)
        .env("TRAIO_IBKR_GATEWAY_PORT", gateway_port.to_string());
    if let Some(port) = configured_server_port() {
        sidecar = sidecar.env("TRAIO_SERVER_PORT", port.to_string());
    }

    let (mut rx, child) = sidecar
        .spawn()
        .map_err(|e| format!("spawn traio-server: {e}"))?;

    let api_base = match wait_for_healthy(&mut rx, &runtime_dir, STARTUP_TIMEOUT) {
        Ok(api_base) => api_base,
        Err(err) => {
            let _ = child.kill();
            return Err(err);
        }
    };

    // `spawn` pipes the sidecar's stdout and stderr through `rx`.  Keeping the
    // receiver alive after startup is essential: if it is dropped, the pipe
    // readers stop and the Go process can terminate when it next writes a log.
    drain_sidecar_events(rx);

    *app.state::<BackendChild>().0.lock().unwrap() = Some(child);
    *app.state::<BackendOwned>().0.lock().unwrap() = true;
    Ok(BackendConnection {
        api_base,
        api_token: read_api_token(&runtime_dir)?,
    })
}

fn drain_sidecar_events(mut events: Receiver<CommandEvent>) {
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stderr(bytes) => {
                    let output = String::from_utf8_lossy(&bytes);
                    eprintln!("[traio-server] {}", output.trim_end());
                }
                CommandEvent::Error(err) => eprintln!("[traio-server] monitor error: {err}"),
                CommandEvent::Terminated(payload) => {
                    eprintln!("[traio-server] {}", terminated_message(payload));
                    break;
                }
                _ => {}
            }
        }
    });
}

#[tauri::command]
pub fn api_token(state: tauri::State<'_, BackendApiToken>) -> Result<String, String> {
    let token = state
        .0
        .lock()
        .map_err(|_| "API token lock poisoned")?
        .clone();
    if token.is_empty() {
        return Err("backend API token is not available".into());
    }
    Ok(token)
}

#[tauri::command]
pub fn api_base(state: tauri::State<'_, BackendApiBase>) -> Result<String, String> {
    let api_base = state
        .0
        .lock()
        .map_err(|_| "backend API base lock poisoned")?
        .clone();
    if api_base.is_empty() {
        return Err("backend API address is not available".into());
    }
    Ok(api_base)
}

fn read_api_token(runtime_dir: &str) -> Result<String, String> {
    let path = std::path::Path::new(runtime_dir).join("api-token");
    let token = std::fs::read_to_string(&path)
        .map_err(|e| format!("read backend API token {}: {e}", path.display()))?;
    let token = token.trim().to_string();
    if token.len() < 32 {
        return Err("backend API token is invalid".into());
    }
    Ok(token)
}

pub fn shutdown_owned(app: &AppHandle) {
    let owned = *app.state::<BackendOwned>().0.lock().unwrap();
    if !owned {
        return;
    }

    if let Some(child) = app.state::<BackendChild>().0.lock().unwrap().take() {
        let _ = child.kill();
    }
    *app.state::<BackendOwned>().0.lock().unwrap() = false;
}

fn configured_server_port() -> Option<u16> {
    if let Ok(value) = std::env::var("TRAIO_SERVER_PORT") {
        if let Ok(port) = value.parse::<u16>() {
            if port > 0 {
                return Some(port);
            }
        }
    }
    if cfg!(debug_assertions) {
        return Some(DEV_SERVER_PORT);
    }
    None
}

fn read_api_base(runtime_dir: &str) -> Result<String, String> {
    let path = std::path::Path::new(runtime_dir).join("api-url");
    let api_base = std::fs::read_to_string(&path)
        .map_err(|e| format!("read backend API URL {}: {e}", path.display()))?;
    let api_base = api_base.trim().to_string();
    server_addr(&api_base)?;
    Ok(api_base)
}

fn server_addr(api_base: &str) -> Result<SocketAddr, String> {
    let address = api_base
        .strip_prefix("http://")
        .ok_or_else(|| format!("backend API URL must use http: {api_base}"))?;
    address
        .parse()
        .map_err(|e| format!("invalid backend API URL {api_base}: {e}"))
}

fn gateway_port() -> u16 {
    if let Ok(value) = std::env::var("TRAIO_IBKR_GATEWAY_PORT") {
        if let Ok(port) = value.parse::<u16>() {
            if port > 0 {
                return port;
            }
        }
    }
    if cfg!(debug_assertions) {
        DEV_GATEWAY_PORT
    } else {
        PROD_GATEWAY_PORT
    }
}

fn server_healthy(api_base: &str) -> bool {
    match server_addr(api_base) {
        Ok(addr) => TcpStream::connect_timeout(&addr, Duration::from_millis(500)).is_ok(),
        Err(_) => false,
    }
}

fn wait_for_healthy(
    events: &mut Receiver<CommandEvent>,
    runtime_dir: &str,
    timeout: Duration,
) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let mut stdout = Vec::new();
    let mut stderr = Vec::new();

    loop {
        while let Ok(event) = events.try_recv() {
            match event {
                CommandEvent::Stdout(bytes) => append_output(&mut stdout, &bytes),
                CommandEvent::Stderr(bytes) => append_output(&mut stderr, &bytes),
                CommandEvent::Error(err) => {
                    return Err(startup_error(
                        format!("failed to monitor traio-server: {err}"),
                        &stderr,
                        &stdout,
                    ));
                }
                CommandEvent::Terminated(payload) => {
                    return Err(startup_error(terminated_message(payload), &stderr, &stdout));
                }
                _ => {}
            }
        }

        if let Ok(api_base) = read_api_base(runtime_dir) {
            if server_healthy(&api_base) {
                return Ok(api_base);
            }
        }
        if Instant::now() >= deadline {
            return Err(startup_error(
                format!(
                    "traio-server did not publish a healthy local API address in time"
                ),
                &stderr,
                &stdout,
            ));
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

fn append_output(output: &mut Vec<u8>, bytes: &[u8]) {
    output.extend_from_slice(bytes);
    output.push(b'\n');
    if output.len() > STARTUP_OUTPUT_LIMIT {
        output.drain(..output.len() - STARTUP_OUTPUT_LIMIT);
    }
}

fn terminated_message(payload: TerminatedPayload) -> String {
    match (payload.code, payload.signal) {
        (Some(code), _) => {
            format!("traio-server exited before becoming ready (exit code {code})")
        }
        (None, Some(signal)) => {
            format!("traio-server exited before becoming ready (signal {signal})")
        }
        (None, None) => "traio-server exited before becoming ready".to_string(),
    }
}

fn startup_error(message: String, stderr: &[u8], stdout: &[u8]) -> String {
    let output = if stderr.is_empty() { stdout } else { stderr };
    let detail = String::from_utf8_lossy(output);
    let detail = detail.trim();
    if detail.is_empty() {
        message
    } else {
        format!("{message}: {detail}")
    }
}

fn runtime_dir() -> String {
    if let Ok(dir) = std::env::var("TRAIO_RUNTIME_DIR") {
        if !dir.is_empty() {
            return dir;
        }
    }

    if cfg!(debug_assertions) {
        if let Some(project_dir) = project_runtime_dir() {
            return project_dir;
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return format!("{home}/Library/Application Support/Traio");
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(app_data) = std::env::var("APPDATA") {
            return format!("{app_data}\\Traio");
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Ok(home) = std::env::var("HOME") {
            return format!("{home}/.local/share/Traio");
        }
    }

    "traio-data".to_string()
}

fn project_runtime_dir() -> Option<String> {
    let mut dir = std::env::current_dir().ok()?;
    loop {
        if dir.join("go.mod").exists() {
            return Some(dir.to_string_lossy().into_owned());
        }
        if !dir.pop() {
            return None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn startup_error_prefers_stderr() {
        let error = startup_error(
            "backend failed".to_string(),
            b"specific stderr\n",
            b"generic stdout\n",
        );
        assert_eq!(error, "backend failed: specific stderr");
    }

    #[test]
    fn startup_error_falls_back_to_stdout() {
        let error = startup_error("backend failed".to_string(), b"", b"startup output\n");
        assert_eq!(error, "backend failed: startup output");
    }

    #[test]
    fn captured_output_keeps_the_most_recent_bytes() {
        let mut output = vec![b'a'; STARTUP_OUTPUT_LIMIT];
        append_output(&mut output, b"last message");
        assert_eq!(output.len(), STARTUP_OUTPUT_LIMIT);
        assert!(output.ends_with(b"last message\n"));
    }
}
