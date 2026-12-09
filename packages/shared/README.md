# @svghub/shared

共享 TypeScript 契约包，集中维护 Web、Server 和其他 workspace 子项目之间复用的类型定义。目前通过 `@svghub/shared/contracts` 导出 API 响应、图标组、图标和数据库原始记录等类型。

## 构建

从仓库根目录构建：

```bash
pnpm --filter @svghub/shared build
```

构建产物写入 `dist/`，由包的 `exports` 配置提供给其他子项目使用。修改共享契约时，应同步检查所有消费方的类型和 API 行为。
