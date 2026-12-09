# 仓库指南

## 项目结构与模块组织

仓库使用 pnpm workspace。`app/svghub/` 是 Tauri 桌面应用，`app/vscode/` 是 VS Code 扩展，`app/spider/` 负责 Iconfont 抓取和导入。`packages/shared/` 持有共用类型契约，`packages/database/` 管理 Spider 所需的数据库连接、schema、迁移、配置和 SVG 存储。运行时数据库、下载的 JSON 和 SVG 资源不要放入源码目录。

## 构建、测试与开发命令

从仓库根目录运行 `pnpm install` 安装 workspace 依赖。

- `pnpm svghub:dev`：启动桌面应用开发环境；`pnpm svghub:app`：构建桌面应用。
- `pnpm vscode:dev`：启动 VS Code 扩展开发环境。
- `pnpm spider:run --help`：查看 Spider 命令。
- `pnpm build`：按依赖顺序构建 workspace，并将 Spider、导入 worker 和数据库迁移组装到根目录 `dist/`。
- 发布 Spider 包前先运行 `pnpm build`，再运行 `npm pack`；发布包通过 `bin/spider.js` 提供 `svghub-spider` 命令。
- `pnpm test`：构建 workspace 并运行各子项目测试；`pnpm lint`：执行 ESLint 检查。
- `pnpm clean`：清理根目录及所有子项目的 `dist/`；`pnpm format` / `pnpm format:check`：格式化或检查工作区。
- `pnpm svghub:release` / `pnpm vscode:release`：分别创建桌面应用和 VS Code 扩展的版本提交与标签并推送。

## 代码风格与命名约定

应用代码使用 TypeScript，并遵循 Prettier 配置：缩进 2 个空格、字符串使用单引号、不加分号、每行宽度 100 个字符。React 组件使用 PascalCase，函数和变量使用 camelCase，Hook 和 ViewModel 以 `use` 开头。Spider 数据库 schema、迁移和数据路径在 `packages/database/` 维护。

## 测试约定

测试放在各子项目的 `tests/` 目录，测试名称应说明所验证的行为。目前未配置覆盖率门槛。改动应说明验证方式和结果。

## 提交与拉取请求

建议使用简短、明确的祈使句，可带模块范围，例如 `fix(svghub): preserve search on tab switch`。PR 应说明改动内容、列出验证结果、关联相关 Issue；涉及界面时附上截图，并注明数据库迁移、数据导入影响和配置变化。

## 安全与配置

不要提交 Cookie、数据库文件或抓取的数据集。运行时数据库和 SVG 默认保存在 `~/.svghub/`：数据库文件为 `icon.db`，SVG 资源在 `svg/`。Spider 的数据目录可由 `SVG_HOME` 环境变量覆盖，相对路径以进程当前工作目录为基准；包管理器启动目录与当前目录不一致时必须使用绝对路径。导入抓取数据会替换目标目录中的数据库和 SVG；导入前应退出所有数据库客户端，并备份需要保留的数据。
