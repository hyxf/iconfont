# SVG Hub desktop

`svghub` is the Tauri desktop application. It uses Tauri SQL and local files directly.

```bash
pnpm --filter @svghub/shared build
pnpm --filter svghub tauri dev
```

## Data

The desktop app directly uses `~/.svghub/icon.db` and `~/.svghub/svg/`, the same data directory used by the existing Spider tools. Startup creates the directory and its `svg/` child if they do not exist. It does not copy or validate the database before opening it.

The first load applies the desktop schema migration to the existing database. Close Spider before importing because Spider replaces the database and SVG directory.

Spider can continue importing downloaded data. **Exit the desktop app before importing**, and point `SVG_HOME` to the desktop data directory:

```bash
SVG_HOME='/path/to/com.seven.svghub/data' pnpm --filter svghub-spider spider import
```

Import replaces `icon.db` and `svg/`, as it does for the Server. Relaunch the desktop app afterward. `SVG_HOME` must be an absolute path in this command.

## Desktop operations

- Search, paging, collection detail and favorites use `@tauri-apps/plugin-sql` with `~/.svghub/icon.db`.
- SVG previews and source files are read from the data root through `@tauri-apps/plugin-fs`.
- SVG and PNG exports use a native save dialog; code copying uses the native clipboard plugin.
- The header's “开机启动” checkbox controls the autostart plugin. It reads the operating system's current setting when the app opens.

Run `pnpm --filter svghub test` for the desktop query and React behavior tests. The pinned Rust plugins support the repository's current Rust 1.89 toolchain.

## macOS releases

Commit all changes, then run `pnpm svghub:release` from the repository root. The script increments the desktop patch version, updates the package, Tauri, Cargo and Cargo.lock versions, creates a release commit and `svghub-v<version>` tag, and pushes the current branch and tag to `origin` atomically. If the push fails, resolve the problem and run `pnpm svghub:release --retry` from the release commit.

The release workflow builds a universal DMG for Apple Silicon and Intel Macs and uploads it to the tag's GitHub Release. The DMG is not signed or notarized.
