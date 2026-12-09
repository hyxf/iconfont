# SVG Hub

SVG Hub 是管理本地 SVG 图标的桌面应用，支持搜索、收藏、预览和导出。仓库还提供 VS Code 扩展，以及从 Iconfont 抓取和导入图标的 Spider。

## 环境与开发

需要 Node.js 20.19.x 或 22.12–25.x、pnpm 12.21.0；桌面应用还需要 Rust 和 Tauri 的平台构建环境。

```bash
pnpm install
pnpm svghub:dev        # 桌面应用开发
pnpm vscode:dev        # VS Code 扩展开发
pnpm spider:run --help # Spider 帮助
```

详情见 [桌面应用](app/svghub/README.md)、[VS Code 扩展](app/vscode/README.md) 和 [Spider](app/spider/README.md)。

## 本地数据

默认数据目录为 `~/.svghub/`，包括 SQLite 数据库 `icon.db`、SVG 文件目录 `svg/` 和 Spider 下载目录 `downloads/`。Spider 可通过进程环境变量 `SVG_HOME` 设置数据目录，相对路径以进程当前工作目录为基准；包管理器启动目录与当前目录不一致时必须使用绝对路径。桌面应用和扩展的数据目录配置请参阅各自的说明。

```bash
pnpm spider run
pnpm spider verify
pnpm spider import --workers 8
```

导入会替换目标目录的数据库和 SVG。导入前请退出桌面应用及其他数据库客户端，并备份需要保留的数据。

## 构建与发布

`pnpm build` 构建 workspace 并将 Spider、导入 worker 和数据库迁移组装到根目录 `dist/`。`npm pack` 可生成包含 `svghub-spider` 命令的发布包。

```bash
pnpm build
pnpm spider --help
npm pack
pnpm svghub:app      # 构建桌面应用
pnpm svghub:release  # 桌面应用 GitHub Release
pnpm vscode:release  # VS Code 扩展 GitHub Release
```

`pnpm test` 构建并运行 workspace 测试；`pnpm lint`、`pnpm format:check` 分别检查代码和格式；`pnpm clean` 清理构建产物。

## 项目结构

```text
app/
  svghub/   Tauri 桌面应用
  vscode/   VS Code 扩展
  spider/   Iconfont 抓取和导入命令
packages/
  shared/   共用类型契约
  database/ 数据库连接、迁移和导入存储
```
