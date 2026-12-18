---
name: support-third
description: 根据图库名称或项目地址，为 SVG Hub 桌面应用接入第三方图标库，包括离线资源、导航、许可证处理和验证。
metadata:
  short-description: 接入并验证第三方图标库
---

# 接入第三方图标库

当用户提供图标库名称或项目、软件包地址，并希望将其接入本仓库的 `app/svghub` 应用时，使用此技能。

## 工作流程

1. 阅读仓库的 `AGENTS.md`，检查当前图库定义、资源准备脚本、应用路由、侧边栏、图标来源注册、收藏处理、设置页图库目录、测试和包管理配置。以当前实现为准，不要假设本指南涵盖了之后的所有重构。
2. 确认官方项目及包含静态 SVG 的软件包。用户只提供名称时，搜索网络确认规范项目和软件包。优先选择官方静态资源包，而非框架组件包。检查软件包清单、导出配置、资源目录、发布版本，以及适用于图标作品的许可证，并固定明确版本。
3. 如果软件包只用于准备应用内置资源，将其作为 `app/svghub` 的开发依赖，并通过 pnpm 更新 `pnpm-lock.yaml`。复制第三方图标前，先确认再分发条款和署名要求。将许可证声明保留在打包后的图库资源中；许可证要求时，也要在应用里显示署名。
4. 在 `app/svghub/src/data/iconLibraries.json` 中添加图库定义，包含稳定的小写 ID、显示名称、规范仓库地址、软件包名、资源准备脚本可用的软件包入口、许可证、默认样式，以及所有支持样式的 ID、标签、资源目录和文件名规则。需要时添加署名元数据。只有现有资源脚本要求时才规范化名称；不要静默丢弃有效图标资源。
5. 按现有架构接入图库：更新 `scripts/prepare-icon-libraries.mjs` 和 `src/api/iconLibraries.ts` 中生成的目录字段；更新 `src/api/iconSources.ts`，包括总图库、收藏及 `favoriteIconSource`；更新 `src/viewmodels/useIconSourceViewModel.ts` 的收藏选项卡、`src/App.tsx` 的路由和 `src/views/MainLayout.tsx` 的侧边栏。确保设置页图库清单能打开仓库地址并显示所需署名。更新相关测试及内置图库文档。
6. 验证接入结果。运行资源准备脚本前，先检查软件包解析方面的边界情况。在 `app/svghub` 目录运行 `node scripts/prepare-icon-libraries.mjs`，然后检查 `public/icon-libraries/catalog.json`，确认新图库的版本、样式 ID、非零图标数量、代表性 SVG 文件及许可证声明均正确。运行 `pnpm --filter svghub test`、`pnpm --filter svghub build` 和 `git diff --check`。自动检查失败时，诊断并修复本次接入引入的问题，然后重跑受影响的检查。若仍有检查受阻或未运行，不要声称已完成全部验证。
7. 汇报图库名称、固定的软件包及版本、支持样式、许可证和署名处理方式、运行的检查及结果，以及任何未解决的限制。

## 本仓库的实现约定

- `app/svghub/scripts/prepare-icon-libraries.mjs` 根据定义和已安装的软件包重新生成 `app/svghub/public/icon-libraries`。这些生成资源供开发版和生产版使用。
- 图库 ID 会用于图标 ID、已保存的收藏、路由键和选项卡键，必须保持稳定且全小写。
- 图库目录和收藏数量逻辑会从 `iconLibraries.json` 派生部分行为；来源注册、路由和侧边栏则是显式列表。接入时要更新所有相关位置。
- 设置页图库清单由图库定义生成，并显示仓库链接和可选署名。
- 仓库链接使用用户提供的规范项目地址。另行核对软件包仓库和许可证；它们可能与项目主页不同。
