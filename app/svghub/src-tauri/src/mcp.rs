use axum::{Router, routing::any_service};
use rmcp::{
    ServerHandler,
    handler::server::{
        router::tool::ToolRouter,
        wrapper::{Json, Parameters},
    },
    schemars, tool, tool_handler, tool_router,
    transport::streamable_http_server::{
        StreamableHttpServerConfig, StreamableHttpService, session::local::LocalSessionManager,
    },
};
use serde::{Deserialize, Serialize};
use sqlx::{
    Row, SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use std::{
    path::{Path, PathBuf},
    sync::Arc,
};
use tokio::{net::TcpListener, sync::Mutex, task::JoinHandle};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

#[derive(Default)]
pub struct McpManager(Mutex<ManagerState>);
#[derive(Default)]
struct ManagerState {
    running: Option<Running>,
    error: Option<String>,
}
struct Running {
    port: u16,
    cancel: CancellationToken,
    task: JoinHandle<Result<(), String>>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatus {
    running: bool,
    port: Option<u16>,
    error: Option<String>,
}

impl McpManager {
    pub async fn status(&self) -> McpStatus {
        let mut guard = self.0.lock().await;
        if guard.running.as_ref().is_some_and(|r| r.task.is_finished()) {
            let running = guard.running.take().unwrap();
            let error = match running.task.await {
                Ok(Err(e)) => e,
                Ok(Ok(())) => "服务意外停止".into(),
                Err(e) => format!("服务任务异常：{e}"),
            };
            guard.error = Some(error);
        }
        McpStatus {
            running: guard.running.is_some(),
            port: guard.running.as_ref().map(|r| r.port),
            error: guard.error.clone(),
        }
    }
    pub async fn set_error(&self, error: String) {
        self.0.lock().await.error = Some(error);
    }
    pub async fn start(&self, port: u16, directory: PathBuf) -> Result<(), String> {
        if port == 0 {
            return Err("端口必须在 1 到 65535 之间".into());
        }
        let mut guard = self.0.lock().await;
        if guard
            .running
            .as_ref()
            .is_some_and(|r| !r.task.is_finished())
        {
            return Err("MCP 服务已经运行".into());
        }
        if let Some(old) = guard.running.take() {
            let _ = old.task.await;
        }
        let options = SqliteConnectOptions::new()
            .filename(directory.join("icon.db"))
            .read_only(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(3)
            .connect_with(options)
            .await
            .map_err(|_| "无法打开当前图标数据库".to_string())?;
        let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port))
            .await
            .map_err(|e| format!("无法监听端口 {port}：{e}"))?;
        let token = CancellationToken::new();
        let service_token = token.clone();
        let server = IconServer {
            pool,
            directory,
            generation: Uuid::new_v4().to_string(),
            tool_router: IconServer::tool_router(),
        };
        let mut config = StreamableHttpServerConfig::default()
            .enforce_origin_validation()
            .with_allowed_origins([format!("http://127.0.0.1:{port}")]);
        config.cancellation_token = token.clone();
        config.max_request_body_bytes = 64 * 1024;
        let service = StreamableHttpService::new(
            move || Ok(server.clone()),
            Arc::new(LocalSessionManager::default()),
            config,
        );
        let router = Router::new().route_service("/mcp", any_service(service));
        let task = tokio::spawn(async move {
            axum::serve(listener, router)
                .with_graceful_shutdown(service_token.cancelled_owned())
                .await
                .map_err(|e| format!("MCP 服务异常停止：{e}"))
        });
        guard.running = Some(Running {
            port,
            cancel: token,
            task,
        });
        guard.error = None;
        Ok(())
    }
    pub async fn stop(&self) -> Result<(), String> {
        let mut guard = self.0.lock().await;
        guard.error = None;
        if let Some(mut running) = guard.running.take() {
            running.cancel.cancel();
            match tokio::time::timeout(std::time::Duration::from_secs(5), &mut running.task).await {
                Ok(Ok(result)) => result?,
                Ok(Err(e)) => return Err(format!("停止服务失败：{e}")),
                Err(_) => {
                    running.task.abort();
                    let _ = running.task.await;
                }
            }
        }
        Ok(())
    }
}

#[derive(Clone)]
struct IconServer {
    pool: SqlitePool,
    directory: PathBuf,
    generation: String,
    tool_router: ToolRouter<Self>,
}
#[derive(Deserialize, schemars::JsonSchema)]
struct SearchInput {
    /// Icon name substring to search, 1–200 characters after trimming. Try synonyms in Chinese and English.
    query: String,
    /// Maximum number of results; defaults to 20 and must be between 1 and 50.
    limit: Option<u32>,
    /// Number of matching icons to skip for pagination; defaults to 0.
    offset: Option<u32>,
    /// When true, return only icons marked as favorites; defaults to false.
    favorites_only: Option<bool>,
}
#[derive(Serialize, schemars::JsonSchema)]
struct SearchItem {
    icon_ref: String,
    name: String,
    collection_name: String,
    collection_source_id: i64,
    source_id: i64,
    is_favorite: bool,
}
#[derive(Serialize, schemars::JsonSchema)]
struct SearchResult {
    items: Vec<SearchItem>,
    total: i64,
    limit: u32,
    offset: u32,
    has_more: bool,
}
#[derive(Deserialize, schemars::JsonSchema)]
struct SvgInput {
    /// Opaque icon_ref from search_icons; expires when the service restarts. Search again if expired.
    icon_ref: String,
    /// SVG version: origin (default) for the original, or show for the preview.
    variant: Option<String>,
}
#[derive(Serialize, schemars::JsonSchema)]
struct SvgResult {
    name: String,
    collection_name: String,
    variant: String,
    svg: String,
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for IconServer {}

#[tool_router(router = tool_router)]
impl IconServer {
    #[tool(
        description = "Search icon names in the local SVG Hub library without modifying it. Matching is by substring, not visual similarity. Try English and Chinese synonyms. Use an icon_ref from the results with get_icon_svg.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn search_icons(
        &self,
        Parameters(input): Parameters<SearchInput>,
    ) -> Result<Json<SearchResult>, String> {
        let query = input.query.trim();
        if query.is_empty() || query.chars().count() > 200 {
            return Err("搜索词必须为 1–200 个字符".into());
        }
        let limit = input.limit.unwrap_or(20);
        if !(1..=50).contains(&limit) {
            return Err("limit 必须在 1–50 之间".into());
        }
        let offset = input.offset.unwrap_or(0);
        let pattern = format!(
            "%{}%",
            query
                .replace('\\', "\\\\")
                .replace('%', "\\%")
                .replace('_', "\\_")
        );
        let filter = if query.chars().count() >= 3 && !query.contains(['\\', '%', '_']) {
            " FROM icon i LEFT JOIN collection c ON c.source_id = i.collection_source_id WHERE i.id IN (SELECT rowid FROM icon_name_fts WHERE name LIKE ?) AND (? = 0 OR i.is_favorite = 1)"
        } else {
            " FROM icon i LEFT JOIN collection c ON c.source_id = i.collection_source_id WHERE i.name LIKE ? ESCAPE '\\' AND (? = 0 OR i.is_favorite = 1)"
        };
        let favorite = input.favorites_only.unwrap_or(false);
        let total: i64 = sqlx::query_scalar(&format!("SELECT COUNT(*){filter}"))
            .bind(&pattern)
            .bind(favorite)
            .fetch_one(&self.pool)
            .await
            .map_err(|_| "查询图标数据库失败".to_string())?;
        let rows = sqlx::query(&format!("SELECT i.id, i.name, COALESCE(c.name, '') AS collection_name, i.collection_source_id, i.source_id, COALESCE(i.is_favorite, 0) AS is_favorite{filter} ORDER BY i.id ASC LIMIT ? OFFSET ?"))
            .bind(&pattern).bind(favorite).bind(i64::from(limit)).bind(i64::from(offset)).fetch_all(&self.pool).await.map_err(|_| "查询图标数据库失败".to_string())?;
        let items = rows
            .into_iter()
            .map(|row| SearchItem {
                icon_ref: format!("{}:{}", self.generation, row.get::<i64, _>("id")),
                name: row.get("name"),
                collection_name: row.get("collection_name"),
                collection_source_id: row.get("collection_source_id"),
                source_id: row.get("source_id"),
                is_favorite: row.get::<i64, _>("is_favorite") != 0,
            })
            .collect::<Vec<_>>();
        let has_more = i64::from(offset) + (items.len() as i64) < total;
        Ok(Json(SearchResult {
            items,
            total,
            limit,
            offset,
            has_more,
        }))
    }
    #[tool(
        description = "Read SVG content without modifying the icon library. Pass an icon_ref returned by search_icons; references expire when the service restarts, so search again if needed.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_icon_svg(
        &self,
        Parameters(input): Parameters<SvgInput>,
    ) -> Result<Json<SvgResult>, String> {
        let (generation, id) = input
            .icon_ref
            .split_once(':')
            .ok_or("图标引用无效，请重新搜索")?;
        if generation != self.generation {
            return Err("图标引用已失效，请重新搜索".into());
        }
        let id: i64 = id.parse().map_err(|_| "图标引用无效，请重新搜索")?;
        let variant = input.variant.unwrap_or_else(|| "origin".into());
        if variant != "origin" && variant != "show" {
            return Err("variant 只能是 origin 或 show".into());
        }
        let row = sqlx::query("SELECT i.name, COALESCE(c.name, '') AS collection_name, i.origin_svg_path, i.show_svg_path FROM icon i LEFT JOIN collection c ON c.source_id = i.collection_source_id WHERE i.id = ?").bind(id).fetch_optional(&self.pool).await.map_err(|_| "查询图标数据库失败")?.ok_or("图标不存在，请重新搜索")?;
        let relative: String = row.get(if variant == "origin" {
            "origin_svg_path"
        } else {
            "show_svg_path"
        });
        let parts: Vec<_> = relative.split('/').collect();
        if parts.len() != 4
            || parts[0] != "svg"
            || !parts[1].bytes().all(|b| b.is_ascii_digit())
            || parts[1].is_empty()
            || !parts[2].bytes().all(|b| b.is_ascii_digit())
            || parts[2].is_empty()
            || !matches!(parts[3], "origin.svg" | "show.svg")
        {
            return Err("SVG 路径无效".into());
        }
        let root = tokio::fs::canonicalize(self.directory.join("svg"))
            .await
            .map_err(|_| "SVG 目录不可用")?;
        let path = tokio::fs::canonicalize(self.directory.join(Path::new(&relative)))
            .await
            .map_err(|_| "SVG 文件不存在或不可读")?;
        if !path.starts_with(&root) {
            return Err("SVG 路径超出数据目录".into());
        }
        use tokio::io::AsyncReadExt;
        let file = tokio::fs::File::open(path)
            .await
            .map_err(|_| "SVG 文件不存在或不可读")?;
        let mut bytes = Vec::new();
        file.take(1024 * 1024 + 1)
            .read_to_end(&mut bytes)
            .await
            .map_err(|_| "读取 SVG 失败")?;
        if bytes.len() > 1024 * 1024 {
            return Err("SVG 文件超过 1 MiB 限制".into());
        }
        let svg = String::from_utf8(bytes).map_err(|_| "SVG 文件不是有效的 UTF-8")?;
        Ok(Json(SvgResult {
            name: row.get("name"),
            collection_name: row.get("collection_name"),
            variant,
            svg,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::Connection;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    async fn post(port: u16, body: &str, session: Option<&str>) -> String {
        let mut stream = tokio::net::TcpStream::connect(("127.0.0.1", port))
            .await
            .unwrap();
        let session = session
            .map(|value| format!("Mcp-Session-Id: {value}\r\n"))
            .unwrap_or_default();
        let request = format!(
            "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept: application/json, text/event-stream\r\nContent-Type: application/json\r\nMCP-Protocol-Version: 2025-11-25\r\n{session}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut response = String::new();
        tokio::time::timeout(
            std::time::Duration::from_secs(5),
            stream.read_to_string(&mut response),
        )
        .await
        .unwrap()
        .unwrap();
        response
    }

    #[tokio::test]
    async fn searches_and_reads_only_current_library_and_rejects_web_origins() {
        let root = std::env::temp_dir().join(format!("svghub-mcp-test-{}", Uuid::new_v4()));
        tokio::fs::create_dir_all(root.join("svg/1/2"))
            .await
            .unwrap();
        super::super::initialize_database(&root, true)
            .await
            .unwrap();
        let options = SqliteConnectOptions::new().filename(root.join("icon.db"));
        let mut db = sqlx::SqliteConnection::connect_with(&options)
            .await
            .unwrap();
        sqlx::query("INSERT INTO collection (source_id, name) VALUES (1, 'Test')")
            .execute(&mut db)
            .await
            .unwrap();
        sqlx::query("INSERT INTO icon (source_id, collection_source_id, name, origin_svg_path, show_svg_path) VALUES (2, 1, 'search', 'svg/1/2/origin.svg', 'svg/1/2/show.svg')").execute(&mut db).await.unwrap();
        db.close().await.unwrap();
        tokio::fs::write(root.join("svg/1/2/origin.svg"), "<svg/>")
            .await
            .unwrap();
        let pool = SqlitePoolOptions::new()
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(root.join("icon.db"))
                    .read_only(true),
            )
            .await
            .unwrap();
        let server = IconServer {
            pool,
            directory: root.clone(),
            generation: "test".into(),
            tool_router: IconServer::tool_router(),
        };
        let result = server
            .search_icons(Parameters(SearchInput {
                query: "search".into(),
                limit: None,
                offset: None,
                favorites_only: None,
            }))
            .await
            .unwrap()
            .0;
        assert_eq!(result.total, 1);
        let svg = server
            .get_icon_svg(Parameters(SvgInput {
                icon_ref: result.items[0].icon_ref.clone(),
                variant: None,
            }))
            .await
            .unwrap()
            .0;
        assert_eq!(svg.svg, "<svg/>");
        assert!(
            server
                .get_icon_svg(Parameters(SvgInput {
                    icon_ref: "old:1".into(),
                    variant: None
                }))
                .await
                .is_err()
        );
        let manager = McpManager::default();
        let probe = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = probe.local_addr().unwrap().port();
        drop(probe);
        manager.start(port, root.clone()).await.unwrap();
        let init = post(port, r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}"#, None).await;
        assert!(init.starts_with("HTTP/1.1 200"), "{init}");
        let session = init
            .lines()
            .find_map(|line| {
                line.split_once(':')
                    .filter(|(name, _)| name.eq_ignore_ascii_case("mcp-session-id"))
                    .map(|(_, value)| value.trim())
            })
            .expect("missing session ID");
        let initialized = post(
            port,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
            Some(session),
        )
        .await;
        assert!(initialized.starts_with("HTTP/1.1 202"), "{initialized}");
        let tools = post(
            port,
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}"#,
            Some(session),
        )
        .await;
        assert!(
            tools.contains("search_icons") && tools.contains("get_icon_svg"),
            "{tools}"
        );
        let tools_payload = tools
            .lines()
            .filter_map(|line| line.strip_prefix("data: "))
            .find(|data| data.starts_with('{'))
            .unwrap();
        let tools_json: serde_json::Value = serde_json::from_str(tools_payload).unwrap();
        let entries = tools_json["result"]["tools"].as_array().unwrap();
        for name in ["search_icons", "get_icon_svg"] {
            let tool = entries.iter().find(|tool| tool["name"] == name).unwrap();
            assert_eq!(tool["annotations"]["readOnlyHint"], true);
            for parameter in if name == "search_icons" {
                vec!["query", "limit", "offset", "favorites_only"]
            } else {
                vec!["icon_ref", "variant"]
            } {
                assert!(
                    tool["inputSchema"]["properties"][parameter]["description"]
                        .as_str()
                        .is_some(),
                    "{name}.{parameter}"
                );
            }
        }
        let search = post(port, r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_icons","arguments":{"query":"search"}}}"#, Some(session)).await;
        assert!(
            search.contains("search") && search.contains("icon_ref"),
            "{search}"
        );
        assert!(!search.contains("\"isError\":true"), "{search}");
        let payload = search
            .lines()
            .filter_map(|line| line.strip_prefix("data: "))
            .find(|data| data.starts_with('{'))
            .expect("missing MCP response");
        let result: serde_json::Value = serde_json::from_str(payload).unwrap();
        let icon_ref = result["result"]["structuredContent"]["items"][0]["icon_ref"]
            .as_str()
            .expect("missing icon ref");
        let request = serde_json::json!({"jsonrpc":"2.0", "id":4, "method":"tools/call", "params":{"name":"get_icon_svg", "arguments":{"icon_ref":icon_ref}}}).to_string();
        let svg = post(port, &request, Some(session)).await;
        assert!(
            svg.contains("<svg/>") && !svg.contains("\"isError\":true"),
            "{svg}"
        );
        for request in [
            r#"{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"search_icons","arguments":{"query":" "}}}"#,
            r#"{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"search_icons","arguments":{"query":"search","limit":51}}}"#,
            r#"{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"get_icon_svg","arguments":{"icon_ref":"expired:1"}}}"#,
        ] {
            let response = post(port, request, Some(session)).await;
            assert!(response.contains("\"isError\":true"), "{response}");
        }
        let mut connection = tokio::net::TcpStream::connect(("127.0.0.1", port))
            .await
            .unwrap();
        connection.write_all(format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: https://evil.example\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes()).await.unwrap();
        let mut response = String::new();
        connection.read_to_string(&mut response).await.unwrap();
        assert!(response.starts_with("HTTP/1.1 403"), "{response}");
        for (host, origin, blocked) in [
            (
                format!("127.0.0.1:{port}"),
                format!("http://127.0.0.1:{port}"),
                false,
            ),
            (
                "evil.example".into(),
                format!("http://127.0.0.1:{port}"),
                true,
            ),
            (
                format!("127.0.0.1:{port}"),
                "http://evil.example".into(),
                true,
            ),
            (
                format!("127.0.0.1:{port}"),
                "http://127.0.0.1:1".into(),
                true,
            ),
        ] {
            let mut connection = tokio::net::TcpStream::connect(("127.0.0.1", port))
                .await
                .unwrap();
            let request = format!(
                "POST /mcp HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
            );
            connection.write_all(request.as_bytes()).await.unwrap();
            let mut response = String::new();
            connection.read_to_string(&mut response).await.unwrap();
            assert_eq!(response.starts_with("HTTP/1.1 403"), blocked, "{response}");
        }
        manager.stop().await.unwrap();
        server.pool.close().await;
        tokio::fs::remove_dir_all(root).await.unwrap();
    }
}
