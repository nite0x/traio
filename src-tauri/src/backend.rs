use std::net::{SocketAddr, TcpStream};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::AppHandle;
use tauri::Manager;
use tauri_plugin_shell::process::CommandChild;
use tauri_plugin_shell::ShellExt;

const PROD_SERVER_PORT: u16 = 38180;
const DEV_SERVER_PORT: u16 = 38181;
const PROD_GATEWAY_PORT: u16 = 5780;
const DEV_GATEWAY_PORT: u16 = 5680;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);

pub struct BackendChild(pub Mutex<Option<CommandChild>>);
pub struct BackendOwned(pub Mutex<bool>);
pub struct BackendApiToken(pub Mutex<String>);

pub fn ensure_started(app: &AppHandle) -> Result<String, String> {
    let runtime_dir = runtime_dir();
    if server_healthy() {
        return read_api_token(&runtime_dir);
    }

    std::fs::create_dir_all(&runtime_dir).map_err(|e| e.to_string())?;
    let port = server_port();
    let gateway_port = gateway_port();

    let sidecar = app
        .shell()
        .sidecar("traio-server")
        .map_err(|e| format!("resolve traio-server sidecar: {e}"))?
        .env("TRAIO_RUNTIME_DIR", &runtime_dir)
        .env("TRAIO_SERVER_PORT", port.to_string())
        .env("TRAIO_IBKR_GATEWAY_PORT", gateway_port.to_string());

    let (_rx, child) = sidecar
        .spawn()
        .map_err(|e| format!("spawn traio-server: {e}"))?;

    if !wait_for_healthy(STARTUP_TIMEOUT) {
        let _ = child.kill();
        return Err(format!(
            "traio-server did not become ready on 127.0.0.1:{port} in time"
        ));
    }

    *app.state::<BackendChild>().0.lock().unwrap() = Some(child);
    *app.state::<BackendOwned>().0.lock().unwrap() = true;
    read_api_token(&runtime_dir)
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

fn server_port() -> u16 {
    if let Ok(value) = std::env::var("TRAIO_SERVER_PORT") {
        if let Ok(port) = value.parse::<u16>() {
            if port > 0 {
                return port;
            }
        }
    }
    if cfg!(debug_assertions) {
        DEV_SERVER_PORT
    } else {
        PROD_SERVER_PORT
    }
}

fn server_addr() -> SocketAddr {
    format!("127.0.0.1:{}", server_port())
        .parse()
        .expect("valid server addr")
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

fn server_healthy() -> bool {
    TcpStream::connect_timeout(&server_addr(), Duration::from_millis(500)).is_ok()
}

fn wait_for_healthy(timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if server_healthy() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    false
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
