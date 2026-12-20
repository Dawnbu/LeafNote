# LeafNote

**English** · [简体中文](README.zh-CN.md)

**A local-first Markdown reader and editor for the desktop.**

[![Latest release](https://img.shields.io/github/v/release/Dawnbu/LeafNote?label=Release)](https://github.com/Dawnbu/LeafNote/releases/latest) [![Build checks](https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml)

[Download for Windows](https://github.com/Dawnbu/LeafNote/releases/latest) · [Features](#features) · [Run from source](#run-from-source) · [Documentation](#documentation) · [Report an issue](https://github.com/Dawnbu/LeafNote/issues/new)

Open project documentation, folders of notes, and individual Markdown files in one window. Browse files on the left, read or edit in the center, and jump between sections using the outline on the right. LeafNote works directly with files on disk, so you can read, search, and edit offline.

![LeafNote on Windows showing a workspace, a Markdown document with a Mermaid diagram and table, and the document outline.](docs/leafnote-screenshot-en.png)

## Get started

1. Download `LeafNote_<version>_x64-setup.exe` from **Assets** on the [latest release](https://github.com/Dawnbu/LeafNote/releases/latest).
2. Run the installer and open LeafNote. Choose **设置 → 语言 → English** to switch from Simplified Chinese. LeafNote remembers your choice.
3. Choose **Open folder** to browse a workspace or **Open file** to read a `.md` or `.markdown` file. You can also drag files and folders into the window.

### Supported platforms

Official installers are available for Windows x64. If Microsoft Edge WebView2 is missing, the installer tries to download the runtime. CI also checks macOS and Linux builds. Native desktop behavior on those platforms still needs testing.

### Updating LeafNote

In official Windows builds from v0.1.1 onward, choose **Settings → About → Update**. LeafNote checks the latest stable GitHub release, verifies the downloaded package, saves your session and drafts, then installs the update and restarts.

For v0.1.0 or a local build without an update key, download the installer manually. The updater uses Tauri signatures. The Windows installer does not carry an Authenticode signature.

## Features

| Task | What you can do |
| --- | --- |
| Organize files | Open multiple workspaces and individual files, pin favorites, revisit recent documents, rearrange sidebar sections, and restore your previous session. **Currently open** lists your tabs and lets you close them all. |
| Read Markdown | View CommonMark and GitHub Flavored Markdown with Shiki syntax highlighting, LaTeX math rendered by KaTeX, Mermaid diagrams, tables, footnotes, callouts, and Obsidian-style links. |
| Navigate | Jump to headings, resume reading, or save one bookmark per document. Preview a linked note in the outline pane with `[[note#heading]]`. Find text in a file or search across workspaces. |
| Edit | Files open in read-only mode. Click the pencil to edit where you were reading. Click a rendered block to edit its Markdown, or switch to Source or Split view. Click the pencil again to return to reading. Saving preserves encoding and line endings. |
| Customize and export | Use **Aa** to adjust type size, font, and reading width. Choose a light, dark, or system theme. LeafNote remembers separate day and night paper colors. Export Markdown or HTML, preview a printout, or save a PDF on Windows. |

Autosave and remote images are off by default. Use the file or folder picker to grant access to local resources outside your authorized folders. LeafNote does not require a cloud service or upload your documents.

For a warm page with brown accents, open **Aa → Light → Sepia**. For the same paper with green accents, choose **Warm paper**. Both options are also available in Settings.

### Windows shortcuts

| Action | Shortcut |
| --- | --- |
| Open file / folder | `Ctrl+O` / `Ctrl+Shift+O` |
| Quick open / command palette | `Ctrl+P` / `Ctrl+Shift+P` |
| Find in document / search workspaces | `Ctrl+F` / `Ctrl+Shift+F` |
| Return to reading / Source / Split while editing | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` |
| Move a sidebar section | Focus its drag handle and press `Alt+↑` / `Alt+↓` |
| Save / close tab | `Ctrl+S` / `Ctrl+W` |
| Toggle workspace sidebar / outline | `Ctrl+B` / `Ctrl+Shift+B` |
| Focus mode / outline / bookmark in reading mode | `F` / `T` / `M` |
| Toggle focus mode / full screen | `Ctrl+Shift+L` / `F11` |

## Run from source

Use Node.js 24, the pnpm version pinned in [package.json](package.json), stable Rust, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Windows development requires the MSVC C++ Build Tools and WebView2.

```bash
git clone https://github.com/Dawnbu/LeafNote.git
cd LeafNote
pnpm install --frozen-lockfile
pnpm tauri dev
```

Use `pnpm tauri dev` for desktop development with filesystem access and native dialogs. For browser-only UI work, run `pnpm dev`.

### Test and package

```bash
pnpm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium
pnpm test:e2e
pnpm tauri build --ci
```

On Windows, the NSIS installer is written to `src-tauri/target/release/bundle/nsis/`.

### Project layout

| Path | Contents |
| --- | --- |
| [`src/`](src/) | React and TypeScript UI, session state, Markdown rendering, editing, and navigation |
| [`src-tauri/`](src-tauri/) | Tauri 2 and Rust file access, file watching, search, OS integration, and printing |
| [`tests/`](tests/) | Rendering tests, browser tests, and Windows desktop regression tests |

## Documentation

[Architecture](docs/Overview.md) · [Application flows](docs/Flow.md) · [Development log](docs/Dev-Log.md) · [Testing and verification](docs/QA.md) · [Windows releases](docs/Release.md)

## Feedback and contributions

To [report an issue](https://github.com/Dawnbu/LeafNote/issues/new), include your LeafNote version, operating system, steps to reproduce, and a small Markdown example you can share. To contribute, branch from `main`, run the relevant tests, and open a pull request targeting `main`.

## License

LeafNote is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.
