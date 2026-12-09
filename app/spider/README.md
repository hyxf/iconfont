# svghub-spider

Spider 从 Iconfont 抓取图标数据。完整流程会把抓取结果保存为 JSON，检查数据完整性，再导入本地 SQLite 数据库和 SVG 文件。默认数据布局如下：

发布版 CLI 提供独立的 `svghub-spider` 命令；在仓库中开发时继续使用 `pnpm spider` 或本目录的 workspace 脚本。

```text
~/.svghub/
  icon.db       # SQLite 数据库
  downloads/    # Spider 完整流程抓取的 JSON
  svg/          # 导入后供应用使用的 SVG 文件
```

Spider 抓取数据和应用运行数据位于同一数据根目录，但保存在不同子目录。导入会重建 `icon.db` 和 `svg/`，保留 `downloads/`。

## 准备

在仓库根目录安装依赖：

```bash
pnpm install
```

查看完整命令及选项：

```bash
pnpm --filter svghub-spider spider --help
pnpm --filter svghub-spider spider run --help
pnpm --filter svghub-spider spider import --help
```

`spider` 使用 `tsx` 运行 TypeScript 源码，并在启动前构建 Database 包，适合日常使用。构建后也可运行编译产物：

```bash
pnpm build
pnpm --filter svghub-spider start run
```

`start` 直接运行 `dist/cli.js`，因此需要先执行根目录的 `pnpm build`。

完整爬虫默认不需要登录 Cookie。如需使用 Iconfont 登录态，可设置 `ICONFONT_COOKIE`，不要把 Cookie 提交到仓库：

```bash
ICONFONT_COOKIE='你的 Cookie' pnpm --filter svghub-spider spider run
```

## 推荐流程：完整抓取、检查并导入

### 1. 抓取

从仓库根目录运行：

```bash
pnpm --filter svghub-spider spider run --workers 8
```

完整抓取默认写入 `~/.svghub/downloads/`，会按顺序执行列表、图集详情和图标详情阶段，输出大致如下：

```text
~/.svghub/downloads/
  pages/          # 图集列表分页
  collections/    # 图集详情
  icons/          # 图标详情和 SVG 内容
  errors.json     # 未成功处理的项目
```

抓取会复用已存在且有效的 JSON。若要重新抓取已有数据，添加 `--refresh`：

```bash
pnpm --filter svghub-spider spider run --refresh --workers 8
```

### 2. 检查抓取结果

```bash
pnpm --filter svghub-spider spider verify
```

验证只读取本地文件，不访问网络，并检查列表、分组详情以及图标的 `origin_file`、`show_svg` 是否有效。只有验证通过后再导入。抓取阶段失败和单项错误会保存在 `~/.svghub/downloads/errors.json`；可先重试失败的图标详情：

```bash
pnpm --filter svghub-spider spider retry-errors --workers 8
pnpm --filter svghub-spider spider verify
```

`retry-errors` 当前只处理 `Icon details` 阶段的失败。列表或图集详情失败时，按需重新运行相应阶段；阶段参数为 `listings`、`collections`、`icons` 或 `all`。例如：

```bash
pnpm --filter svghub-spider spider run --stage icons --workers 8
```

后续阶段依赖前序阶段已生成的数据。首次抓取建议直接运行默认的 `all`，不要跳过列表或图集详情阶段。

### 3. 导入数据库和 SVG

先退出正在使用数据库的桌面应用和 VS Code 扩展，再导入：

```bash
pnpm --filter svghub-spider spider import --workers 8
```

如果 `errors.json` 记录了 Iconfont 返回 404 的已删除图标，可以使用 `pnpm spider:run import --skip-deleted` 跳过这些缺失文件。其他缺失或损坏的图标仍会使导入失败；跳过的图标不会出现在新数据库中。

如果原始 SVG 已损坏且无法修复，可额外指定 `--skip-invalid-svg` 跳过对应图标，命令会逐项输出被跳过的图标。JSON 缺失、格式错误或文件写入失败仍会中止导入。跳过的图标不会出现在新数据库中。

`--input` 指向抓取结果目录，默认为 `~/.svghub/downloads/`。也可使用快捷命令导入默认目录：

```bash
pnpm --filter svghub-spider importdb --workers 8
```

导入会先在临时目录构建并校验数据库和 SVG，成功后再替换目标数据目录中的 `icon.db`、SQLite 附属文件和 `svg/` 目录，不会删除同级的 `downloads/`。导入失败时会清理临时产物并保留现有数据。若导入在替换过程中被强制中断，下次导入会根据 `SVG_HOME/.svghub-import-journal.json` 自动恢复旧数据或清理已完成导入的备份；默认路径是 `~/.svghub/.svghub-import-journal.json`。默认目标数据目录是 `~/.svghub/`。如需更改数据根目录，在运行命令前设置进程环境变量 `SVG_HOME`；相对路径以进程当前工作目录为基准；包管理器启动目录与当前目录不一致时必须使用绝对路径。Spider 的默认抓取目录和导入目录会随 `SVG_HOME` 一起移动：

如果输入包含 `pages/`，导入只使用当前列表中的图集；列表缺失或不完整时会中止。合法的空列表会替换为不含图集和图标的数据库及空 SVG 目录。没有 `pages/` 的独立数据集仍按 `collections/` 中的文件导入。

```dotenv
SVG_HOME=/path/to/svghub-data
```

导入前请确认 `SVG_HOME` 指向正确位置，并备份需要保留的数据。导入目录与抓取输入目录不能重叠。导入失败时工具会清理本次创建的数据库和 SVG 文件。

## 抓取选项

`spider run` 和 `retry-errors` 支持以下请求选项：

| 选项                  | 默认值 | 说明                                                        |
| --------------------- | ------ | ----------------------------------------------------------- |
| `--workers <count>`   | `16`   | 并行详情请求数，范围为 1–64                                 |
| `--delay <seconds>`   | `0.3`  | 请求间隔秒数，可为 `0`                                      |
| `--timeout <seconds>` | `20`   | 单次请求超时秒数，必须大于 0                                |
| `--retries <count>`   | `3`    | 单次请求失败后的重试次数                                    |
| `--limit <count>`     | `15`   | 每页图集数，范围为 1–15，仅用于 `run`                       |
| `--stage <stage>`     | `all`  | 只运行指定阶段：`listings`、`collections`、`icons` 或 `all` |
| `--refresh`           | 关闭   | 重新获取已有 JSON，仅用于 `run`                             |
| `--ignore-errors`     | 关闭   | 跳过 `errors.json` 中已记录的项目，仅用于 `run`             |

完整流程可通过 `--output <dir>` 指定 JSON 目录、通过 `import --input <dir>` 指定导入来源。相对路径与 `SVG_HOME` 一样，以进程当前工作目录为基准；包管理器启动目录与当前目录不一致时必须使用绝对路径。指定目录必须与 `icon.db` 和 `svg/` 输出目录分开；默认的 `~/.svghub/downloads/` 已满足此要求。示例：

```bash
pnpm --filter svghub-spider spider --output "$HOME/my-icon-data" run
pnpm --filter svghub-spider spider import --input "$HOME/my-icon-data"
```

## 相关命令

```bash
pnpm --filter svghub-spider build
pnpm --filter svghub-spider lint
pnpm --filter svghub-spider test
```

数据库 schema、迁移、连接和 SVG 路径由 `@svghub/database` 管理。
