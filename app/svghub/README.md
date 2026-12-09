# SVG Hub desktop

`svghub` is the Tauri desktop application. It uses Tauri SQL and local files directly.

```bash
pnpm --filter @svghub/shared build
pnpm --filter svghub tauri dev
```

## Data

The desktop app defaults to `~/.svghub/icon.db` and `~/.svghub/svg/`. Choose a different data directory in Settings and reload the application to use its `icon.db` and `svg/`. Changing the directory does not move existing data. Choosing an empty directory creates a database there; an existing database must have a compatible SVG Hub schema. If a configured directory or its database becomes unavailable, the app reports an error instead of creating a replacement database.

Close the desktop app before importing because Spider replaces the database and SVG directory.

Spider can continue importing downloaded data. **Exit the desktop app before importing**, and point `SVG_HOME` to the desktop data directory:

```bash
SVG_HOME='/path/to/com.seven.svghub/data' pnpm --filter svghub-spider spider import
```

Import replaces `icon.db` and `svg/`, as it does for the Server. Relaunch the desktop app afterward. `SVG_HOME` must be an absolute path in this command.

## Desktop operations

- Application settings are stored by Tauri Store in `settings.json` under the app data directory (on macOS, `~/Library/Application Support/com.seven.svghub/`). Autostart is controlled by the operating system; its current state is synchronized to the store at startup and when the setting is opened or changed.
- Search, paging, collection detail and favorites use `@tauri-apps/plugin-sql` with `icon.db` in the selected directory.
- SVG previews and source files are read from the data root through `@tauri-apps/plugin-fs`.
- SVG and PNG exports use a native save dialog; code copying uses the native clipboard plugin.
- The header's “开机启动” checkbox controls the autostart plugin. It reads the operating system's current setting when the app opens.

Run `pnpm --filter svghub test` for the desktop query and React behavior tests. The pinned Rust plugins support the repository's current Rust 1.89 toolchain.

## macOS releases

Commit all changes, then run `pnpm svghub:release` from the repository root. The script increments the desktop patch version, updates the package, Tauri, Cargo and Cargo.lock versions, creates a release commit and `svghub-v<version>` tag, and pushes the current branch and tag to `origin` atomically. If the push fails, resolve the problem and run `pnpm svghub:release --retry` from the release commit.

The release workflow builds a universal DMG for Apple Silicon and Intel Macs and uploads it to the tag's GitHub Release. The DMG is not signed or notarized.
