use sqlx::{
    Connection,
    sqlite::{SqliteConnectOptions, SqliteConnection},
};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};
use tauri::{Emitter, Manager};
#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
mod mcp;

#[tauri::command]
async fn mcp_status(manager: tauri::State<'_, mcp::McpManager>) -> Result<mcp::McpStatus, String> {
    Ok(manager.status().await)
}

#[tauri::command]
async fn mcp_start(
    port: u16,
    manager: tauri::State<'_, mcp::McpManager>,
    directory: tauri::State<'_, DataDirectory>,
) -> Result<(), String> {
    let directory = directory
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("数据目录尚未初始化")?;
    match manager.start(port, directory).await {
        Ok(()) => Ok(()),
        Err(error) => {
            manager.set_error(error.clone()).await;
            Err(error)
        }
    }
}

#[tauri::command]
async fn mcp_stop(manager: tauri::State<'_, mcp::McpManager>) -> Result<(), String> {
    manager.stop().await
}

#[derive(Default)]
struct DataDirectory(Mutex<Option<PathBuf>>);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initializes_an_empty_database_without_overwriting_existing_data() {
        tauri::async_runtime::block_on(async {
            let directory = std::env::temp_dir().join(format!(
                "svghub-test-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            std::fs::create_dir(&directory).unwrap();
            initialize_database(&directory, true).await.unwrap();
            let options = SqliteConnectOptions::new().filename(directory.join("icon.db"));
            let mut db = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query("INSERT INTO collection (source_id, name) VALUES (1, 'saved')")
                .execute(&mut db)
                .await
                .unwrap();
            initialize_database(&directory, false).await.unwrap();
            let name: String =
                sqlx::query_scalar("SELECT name FROM collection WHERE source_id = 1")
                    .fetch_one(&mut db)
                    .await
                    .unwrap();
            assert_eq!(name, "saved");
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM icon_name_fts")
                .fetch_one(&mut db)
                .await
                .unwrap();
            assert_eq!(count, 0);
            sqlx::query("DROP TABLE icon_name_fts")
                .execute(&mut db)
                .await
                .unwrap();
            db.close().await.unwrap();
            assert!(
                initialize_database(&directory, false)
                    .await
                    .unwrap_err()
                    .contains("结构不兼容")
            );

            let missing = directory.join("missing");
            std::fs::create_dir(&missing).unwrap();
            assert!(
                initialize_database(&missing, false)
                    .await
                    .unwrap_err()
                    .contains("找不到 icon.db")
            );
            assert!(!missing.join("icon.db").exists());

            let incompatible = directory.join("incompatible");
            std::fs::create_dir(&incompatible).unwrap();
            let options = SqliteConnectOptions::new()
                .filename(incompatible.join("icon.db"))
                .create_if_missing(true);
            let mut other = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query("CREATE TABLE unrelated (value TEXT)")
                .execute(&mut other)
                .await
                .unwrap();
            other.close().await.unwrap();
            assert!(
                initialize_database(&incompatible, true)
                    .await
                    .unwrap_err()
                    .contains("结构不兼容")
            );
            let options = SqliteConnectOptions::new().filename(incompatible.join("icon.db"));
            let mut other = SqliteConnection::connect_with(&options).await.unwrap();
            let count: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='unrelated'",
            )
            .fetch_one(&mut other)
            .await
            .unwrap();
            assert_eq!(count, 1);
            other.close().await.unwrap();
            std::fs::remove_dir_all(directory).unwrap();
        });
    }
}

async fn initialize_database(directory: &Path, allow_create: bool) -> Result<(), String> {
    let db_path = directory.join("icon.db");
    let is_new = !db_path.exists();
    if is_new && !allow_create {
        return Err("数据目录中找不到 icon.db，请检查目录或重新选择".into());
    }
    let options = SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(is_new && allow_create);
    let mut connection = SqliteConnection::connect_with(&options)
        .await
        .map_err(|error| format!("无法打开数据目录中的 icon.db：{error}"))?;
    if is_new {
        let mut transaction = connection
            .begin()
            .await
            .map_err(|error| error.to_string())?;
        sqlx::Executor::execute(
            &mut *transaction,
            include_str!("../migrations/0001_initial.sql"),
        )
        .await
        .map_err(|error| error.to_string())?;
        transaction
            .commit()
            .await
            .map_err(|error| error.to_string())?;
    }
    for query in [
        "SELECT id, source_id, name, description, slug, icons_count, visits_count, likes_count, favorite_count, is_favorite, created_at, updated_at FROM collection LIMIT 0",
        "SELECT id, source_id, collection_source_id, name, origin_svg_path, show_svg_path, is_favorite, created_at, updated_at FROM icon LIMIT 0",
        "SELECT rowid, name FROM icon_name_fts LIMIT 0",
    ] {
        sqlx::query(query)
            .fetch_optional(&mut connection)
            .await
            .map_err(|error| {
                format!("icon.db 结构不兼容，请选择有效的 SVG Hub 数据目录：{error}")
            })?;
    }
    Ok(())
}

#[tauri::command]
async fn data_directory(
    app: tauri::AppHandle,
    configured: Option<String>,
    state: tauri::State<'_, DataDirectory>,
) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    let allow_create = configured.is_none();
    let directory = configured
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".svghub"));
    if !directory.is_absolute() {
        return Err("数据目录必须是绝对路径".into());
    }
    if allow_create {
        std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    } else if !directory.is_dir() {
        return Err("数据目录不可用，请检查磁盘或重新选择目录".into());
    }
    initialize_database(&directory, allow_create).await?;
    std::fs::create_dir_all(directory.join("svg")).map_err(|error| error.to_string())?;
    *state.0.lock().map_err(|error| error.to_string())? = Some(directory.clone());
    Ok(directory.to_string_lossy().into_owned())
}

#[tauri::command]
async fn validate_data_directory(directory: String) -> Result<(), String> {
    let path = Path::new(&directory);
    if !path.is_absolute() || !path.is_dir() {
        return Err("请选择存在的绝对路径目录".into());
    }
    std::fs::read_dir(path).map_err(|error| error.to_string())?;
    initialize_database(path, true).await?;
    std::fs::create_dir_all(path.join("svg")).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
async fn read_svg(
    state: tauri::State<'_, DataDirectory>,
    relative_path: String,
) -> Result<String, String> {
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
    let directory = state
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .ok_or("数据目录尚未初始化")?;
    std::fs::read_to_string(directory.join(relative_path)).map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(DataDirectory::default())
        .manage(mcp::McpManager::default())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            #[cfg(desktop)]
            {
                let settings = MenuItem::with_id(
                    app,
                    "settings",
                    "设置…",
                    true,
                    Some("CmdOrCtrl+,"),
                )?;
                let separator = PredefinedMenuItem::separator(app)?;
                let quit = PredefinedMenuItem::quit(app, Some("退出 SVG Hub"))?;
                let app_menu = Submenu::with_items(
                    app,
                    "SVG Hub",
                    true,
                    &[&settings, &separator, &quit],
                )?;
                app.set_menu(Menu::with_items(app, &[&app_menu])?)?;
                app.on_menu_event(|app, event| {
                    if event.id() == "settings" {
                        let _ = app.emit("navigate-settings", ());
                    }
                });
            }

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
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(5));
                if let Some(window) = app_handle.get_webview_window("main") {
                    match window.is_visible() {
                        Ok(false) => {
                            if let Err(error) = window.show() {
                                eprintln!("启动兜底显示主窗口失败: {error}");
                            }
                        }
                        Ok(true) => {}
                        Err(error) => eprintln!("检查主窗口显示状态失败: {error}"),
                    }
                }
            });
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            data_directory,
            validate_data_directory,
            read_svg,
            mcp_status,
            mcp_start,
            mcp_stop
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
