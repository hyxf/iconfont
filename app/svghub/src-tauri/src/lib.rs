use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

#[tauri::command]
async fn data_directory(app: tauri::AppHandle) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    let directory = home.join(".svghub");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    std::fs::create_dir_all(directory.join("svg")).map_err(|error| error.to_string())?;
    Ok(directory.to_string_lossy().into_owned())
}

#[tauri::command]
async fn read_svg(app: tauri::AppHandle, relative_path: String) -> Result<String, String> {
    let valid = relative_path.strip_prefix("svg/").is_some_and(|path| {
        let parts: Vec<_> = path.split('/').collect();
        parts.len() == 3
            && parts[0].bytes().all(|byte| byte.is_ascii_digit())
            && parts[1].bytes().all(|byte| byte.is_ascii_digit())
            && matches!(parts[2], "origin.svg" | "show.svg")
    });
    if !valid {
        return Err("无效的 SVG 路径".into());
    }
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    std::fs::read_to_string(home.join(".svghub").join(relative_path))
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "initial_desktop_schema",
        sql: include_str!("../migrations/0001_initial.sql"),
        kind: MigrationKind::Up,
    }];
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:icon.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Some(monitor) = window.current_monitor()? {
                    let scale = monitor.scale_factor();
                    let screen = monitor.size().to_logical::<f64>(scale);
                    let width = (screen.width * 0.88).min(1440.0).max(900.0);
                    let height = (screen.height * 0.88).min(1000.0).max(650.0);
                    window.set_size(tauri::LogicalSize::new(width, height))?;
                    window.center()?;
                }
                window.set_min_size(Some(tauri::LogicalSize::new(900.0, 650.0)))?;
            }
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![data_directory, read_svg])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
