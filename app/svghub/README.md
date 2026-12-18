# SVG Hub desktop

`svghub` is the Tauri desktop application. It uses Tauri SQL and local files directly.

```bash
pnpm --filter @svghub/shared build
pnpm --filter svghub tauri dev
```

## Data

The desktop app defaults to `~/.svghub/icon.db` and `~/.svghub/svg/`. Choose a different data directory in Settings and reload the application to use its `icon.db` and `svg/`. Changing the directory does not move existing data. Choosing an empty directory creates a database there; an existing database must have a compatible SVG Hub schema. If a configured directory or its database becomes unavailable, the app reports an error instead of creating a replacement database.

Third-party library favorites are stored in `fav.json` in the active data directory. Each directory has its own favorites; changing directories takes effect after reloading. Favorites previously saved in application settings are not imported. SVG Hub icon and group favorites remain in `icon.db`.

Close the desktop app before importing because Spider replaces the database and SVG directory.

Spider can continue importing downloaded data. **Exit the desktop app before importing**, and point `SVG_HOME` to the desktop data directory:

```bash
SVG_HOME='/path/to/com.seven.svghub/data' pnpm --filter svghub-spider spider import
```

Import replaces `icon.db` and `svg/`, as it does for the Server. Relaunch the desktop app afterward. `SVG_HOME` must be an absolute path in this command.

## Local MCP service

Open **MCP** in the desktop navigation, select a port, and start the service. It listens only on `127.0.0.1` and stops when SVG Hub exits. The page can enable automatic MCP startup separately from the operating system's application autostart setting.

To connect Codex, run the command shown on the MCP page, for example:

```bash
codex mcp add svghub --url http://127.0.0.1:3456/mcp
```

Start a new Codex session after adding the server. Codex can search icon names with `search_icons` and retrieve SVG text with `get_icon_svg`. Search results are valid only until the MCP service restarts. The service reads the active desktop data directory and does not modify icons. Local applications can access the unauthenticated service; do not expose it to a network. Close SVG Hub before importing or replacing the database.

Codex can reconnect after the service restarts on the same port, but existing icon references expire. If the port changes, update the URL in the Codex MCP configuration and restart the Codex session or reload its MCP configuration. To replace the CLI entry, run `codex mcp remove svghub`, then run the new `codex mcp add` command shown in SVG Hub.

The official `@modelcontextprotocol/conformance` server scenarios `server-initialize`, `ping`, `tools-list`, and `dns-rebinding-protection` apply to SVG Hub. Other scenarios may require the conformance suite's example tools, resources, or prompts, which SVG Hub does not expose. The Rust MCP tests additionally exercise SVG Hub tool calls, invalid inputs, and expired references.

## Desktop operations

- Application settings are stored by Tauri Store in `settings.json` under the app data directory (on macOS, `~/Library/Application Support/com.seven.svghub/`). Autostart is controlled by the operating system; its current state is synchronized to the store at startup and when the setting is opened or changed.
- Search, paging, collection detail and favorites use `@tauri-apps/plugin-sql` with `icon.db` in the selected directory.
- SVG previews and source files are read from the data root through `@tauri-apps/plugin-fs`.
- SVG and PNG exports use a native save dialog; code copying uses the native clipboard plugin.
- The header's “开机启动” checkbox controls the autostart plugin. It reads the operating system's current setting when the app opens.

## Built-in icon libraries

Solar Icons is bundled from `@solar-icons/static` and can be browsed offline.

Lucide, Tabler Icons, Phosphor Icons, Heroicons, Bootstrap Icons, Remix Icon, Fluent System Icons, Carbon Icons, Iconoir, Material Symbols, MDI, Ionicons and Octicons are bundled for offline browsing. Their SVG files and license texts are copied from the pinned npm packages by `scripts/prepare-icon-libraries.mjs` before development and production builds. Each library's favorites are stored separately in the app's `settings.json`; SVG Hub collection and icon favorites remain in `icon.db`.

Run `pnpm --filter svghub test` for the desktop query and React behavior tests. The pinned Rust plugins support the repository's current Rust 1.89 toolchain.

## macOS releases

Commit all changes, then run `pnpm svghub:release` from the repository root. The script increments the desktop patch version, updates the package, Tauri, Cargo and Cargo.lock versions, creates a release commit and `svghub-v<version>` tag, and pushes the current branch and tag to `origin` atomically. If the push fails, resolve the problem and run `pnpm svghub:release --retry` from the release commit.

The release workflow builds separate DMGs for Apple Silicon and Intel Macs and uploads both to the tag's GitHub Release. The DMGs are not signed or notarized.

Fluent System Icons use the MIT license included in `resources/licenses/fluent-icons-LICENSE`, sourced from the official 1.1.343 release.

Carbon Icons use the Apache 2.0 license included in `resources/licenses/carbon-icons-LICENSE`, sourced from the official 11.94.0 release.

MDI 7.4.47 excludes icons tagged `Brand / Logo`, which the upstream license documentation excludes from its general icon license. The bundled license notice and Apache 2.0 text are in `resources/licenses/mdi-LICENSE`.

Ionicons SVGs and MIT license are copied from the pinned `ionicons` package. Its Stencil dependency is excluded by the workspace override; the app uses only SVG files.

Solar Icons SVGs are copied from the pinned `@solar-icons/static` package. Their CC BY 4.0 attribution to 480 Design is shown in the third-party library list, and the upstream attribution notice is bundled with the library assets.
