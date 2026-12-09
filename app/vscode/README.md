# SVG Hub for VS Code

在 VS Code 侧边栏浏览、搜索和收藏本机 SVG Hub 图标及图集。插件直接访问已有 SQLite 数据库，无需启动服务；收藏与 SVG Hub 共享。

侧边栏的 Lucide 视图内置 Lucide SVG，可离线搜索、预览、复制和收藏，无需数据库。Lucide 收藏保存在 VS Code 的本地插件状态中，不与 SVG Hub 数据库或 Web 端共享。Lucide 图标及许可证随插件分发。

Tabler Icons 和 Phosphor Icons 也以内置来源提供相同的离线搜索、预览、复制和收藏功能。Tabler 同时提供 Outline 与 Filled；Phosphor 提供 Thin、Light、Regular、Bold、Fill 和 Duotone。每个来源的收藏独立保存在 VS Code 插件状态中，SVG 与许可证随插件分发。

样式筛选位于各图标视图标题栏的“更多”菜单中，展开“Icon style”子菜单后可选“All styles”或单个样式。Lucide 提供 Outline 单一样式，也通过同一入口筛选。

## 配置

- `svghub.dataDirectory`：数据目录，默认 `~/.svghub`。支持绝对路径和 `~/`，目录应包含 `icon.db` 和 `svg/`。
- `svghub.pageSize`：每页数量，默认为 50。
- `svghub.views.lucide.enabled`、`svghub.views.tabler.enabled`、`svghub.views.phosphor.enabled`：分别控制侧边栏中 Lucide、Tabler 和 Phosphor 视图的显示，默认均为开启。可在 VS Code 设置页搜索 `SVG Hub` 单独切换。

侧边栏标题栏中的齿轮按钮会打开 SVG Hub 插件的全部设置。

插件运行于本机扩展宿主，远程窗口也使用本机目录。Web 版 VS Code 不受支持。修改数据目录后自动重新连接；其他进程修改数据后点击侧边栏刷新。Spider 导入替换数据前请关闭 VS Code 中的插件和其他访问数据库的服务，导入完成后再打开。

## 开发和打包

从仓库根目录运行 `pnpm install`，然后执行 `pnpm vscode:dev` 构建并启动 VS Code 扩展开发窗口。开发环境需要 Node.js 22.13 或更新版本及 PATH 中的 `code` 命令。

插件使用扩展宿主内置的 `node:sqlite`，需要 VS Code 1.101 或更新版本。执行 `pnpm --filter svghub-vscode package:vsix` 构建通用 VSIX，产物位于 `app/vscode/dist/svghub.vsix`，无需安装或重建 SQLite 原生模块。

插件数据库测试需要 Node.js 22.13 或更新版本；在不提供 `node:sqlite` 的 Node.js 版本中，这些测试会标记为跳过。完整验证插件时请使用受支持的 Node.js 版本。

## 扩展图标来源

源码分为三层：`src/core/` 放置来源接口、页面消息契约和筛选队列；`src/pages/` 放置 Webview 页面；`src/adapters/` 放置 VS Code 控制器、数据库访问和图标来源实现。核心层不依赖 VS Code API，页面与适配层通过核心层的消息契约通信。

SVG Hub 和 Lucide 共用视图与控制器。新增来源时，在 `src/adapters/sources/` 实现 `src/core/types.ts` 中的 `IconSource`；需要图集功能时同时实现 `CollectionSource`。在 `src/adapters/sources/registry.ts` 注册视图、资源目录和来源工厂，并在 `package.json` 中声明 VS Code 视图及标题栏命令。内置资源还需加入构建与 VSIX 打包脚本。来源负责验证图标 ID 和文件路径，控制器负责 Webview URI 与资源访问范围。

## 插件更新

扩展启动后会自动检查更新，也可从命令面板运行 `SVG Hub: Check for Updates`。更新来自本仓库的 GitHub Release，下载后会验证 SHA-256，再交给 VS Code 安装。设置 `svghub.update.enabled` 或 `svghub.update.autoCheck` 为 `false` 可关闭启动检查；手动检查仍可使用。

## GitHub Release

提交所有更改后，在仓库根目录运行 `pnpm vscode:release`。脚本将扩展版本的补丁号加一（例如从 `1.0.1` 更新到 `1.0.2`），创建版本提交和 `v<版本>` 标签，并将当前分支与标签一起推送到 `origin`。工作流会测试、打包并创建 GitHub Release，上传带版本号的附件（例如 `svghub-1.0.2.vsix`）。如果推送失败，排除原因后可运行 `pnpm vscode:release --retry` 重试当前版本；不要再次运行不带参数的命令，否则会递增版本。重新运行工作流时会核对已有 VSIX；若重新构建的内容不同，工作流会停止并保留原附件，避免破坏已部署的校验和。

首次发布前，需在仓库 Settings → Pages 中将 Source 设置为 GitHub Actions，并允许 `github-pages` 环境从版本标签部署。工作流发布 VSIX 后部署更新清单至 `https://hyxf.github.io/iconfont/update/stable.json`；该部署会替换整个 Pages 站点，如已有站点，应先合并其内容。已有更新版本的 Release 时，旧版本工作流不会部署清单。发布工作流会排队运行（最多 100 个等待任务）。旧版插件需要手动安装首次带更新功能的 VSIX，之后才能使用插件内升级。
