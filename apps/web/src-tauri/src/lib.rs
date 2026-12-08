mod backend;

use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .manage(backend::BackendChild(std::sync::Mutex::new(None)))
        .manage(backend::BackendOwned(std::sync::Mutex::new(false)))
        .manage(backend::BackendApiToken(std::sync::Mutex::new(
            String::new(),
        )))
        .manage(backend::BackendApiBase(
            std::sync::Mutex::new(String::new()),
        ))
        .invoke_handler(tauri::generate_handler![
            backend::api_token,
            backend::api_base,
        ])
        .setup(|app| {
            match backend::ensure_started(app.handle()) {
                Ok(connection) => {
                    *app.state::<backend::BackendApiToken>().0.lock().unwrap() =
                        connection.api_token;
                    *app.state::<backend::BackendApiBase>().0.lock().unwrap() = connection.api_base;
                }
                Err(err) => eprintln!("[traio] backend: {err}"),
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| {
        if matches!(event, RunEvent::Exit) && cfg!(debug_assertions) {
            backend::shutdown_owned(app);
        }
    });
}
