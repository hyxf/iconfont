# @svghub/database

Workspace 包，集中维护 SQLite/Drizzle 数据库连接、schema、迁移、查询服务、导入写入器、SVG 存储以及 `SVG_HOME` 数据路径配置。Spider 的导入流程通过此包访问数据库。

迁移文件位于 `src/db/migrations/`，Drizzle Kit 配置由本包根目录的 `drizzle.config.ts` 管理。数据库操作命令统一由本包提供，可从仓库根目录运行：

```bash
pnpm --filter @svghub/database db:generate
pnpm --filter @svghub/database db:migrate
pnpm --filter @svghub/database db:push
pnpm --filter @svghub/database db:pull
pnpm --filter @svghub/database db:studio
```

Spider 导入通过 `migrateDb` 执行迁移。

数据库 `icon.db` 和 SVG 文件默认存放在 `~/.svghub/`。可通过进程环境变量 `SVG_HOME` 配置数据目录；相对路径以进程当前工作目录为基准；包管理器启动目录与当前目录不一致时必须使用绝对路径。
