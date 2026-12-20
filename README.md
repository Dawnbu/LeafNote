<p align="center">
  <img src="docs/leafnote-banner.svg" width="100%" alt="LeafNote">
</p>

<p align="center">
  <strong>A Markdown reader that remembers where you left off.</strong><br>
  Open a folder on your desktop. Read your notes, follow links, and edit in place.
</p>

<p align="center">
  <a href="https://github.com/Dawnbu/LeafNote/releases/latest"><img src="https://img.shields.io/github/v/release/Dawnbu/LeafNote?style=flat-square&amp;color=26644e&amp;label=release" alt="Latest release"></a>
  <a href="https://github.com/Dawnbu/LeafNote/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/Dawnbu/LeafNote/check.yml?branch=main&amp;style=flat-square&amp;label=checks&amp;color=26644e" alt="Build and test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-b4713e?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/Dawnbu/LeafNote/releases/latest">Download for Windows ↓</a></strong> &nbsp;·&nbsp; <a href="#documentation">Docs</a> &nbsp;·&nbsp; <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/leafnote-screenshot-dark-en.png">
  <img src="docs/leafnote-screenshot-en.png" width="100%" alt="LeafNote showing a Markdown guide to message queues, with open files on the left and a linked outline on the right.">
</picture>

## Quick start

1. On Windows x64, open the [latest release](https://github.com/Dawnbu/LeafNote/releases/latest). Under **Assets**, download and run the installer ending in `_x64-setup.exe`.
2. For English, go to **设置 → 外观与阅读 → 语言 → English**. LeafNote remembers your choice.
3. Drop a Markdown file or a folder onto the window. Press <kbd>F</kbd> to hide the panels and start reading. Press it again to bring them back.

LeafNote reads `.md` and `.markdown` files right where you keep them. You can read, search, and edit offline without an account or an import step.

## Reading with LeafNote

**Follow a reference without losing your place.** Click a link like `[[The outbox pattern#Retries]]` to preview the linked section beside the current page. Open the full note if you want to keep going, or close the preview to return to the outline.

**Save a spot for later.** Press <kbd>M</kbd> to bookmark a table in chapter three. If you close the file in chapter seven, LeafNote opens it there next time. Click **My bookmark** in the outline to jump back to the table. Each file has one bookmark.

**Set the page for day and night.** Open **Aa** to adjust the typeface, size, and line width. Try **Light → Sepia** for brown accents or **Warm paper** for green. Switch to **Dark** and choose a night paper. LeafNote remembers both choices.

**Fix a line as you read.** Files open in reading mode. Click a paragraph, then the pencil to start editing near that spot. Work in Live preview, Source, or Split view. Save with <kbd>Ctrl</kbd> + <kbd>S</kbd> and click the pencil again to return to reading.

<details>
<summary><strong>Files, Markdown support, and export</strong></summary>

- **Workspace** — Open multiple folders alongside individual files. Drag tabs and sidebar sections to reorder them. Revisit favorites and recent files, or close all tabs from **Currently open**.
- **Rendering** — CommonMark and GitHub Flavored Markdown, tables, footnotes, callouts, Shiki code highlighting, Mermaid diagrams, and LaTeX math rendered by KaTeX.
- **Local files** — Saving preserves the original encoding and line endings. Autosave and remote images are off by default. Use the file or folder picker to grant access to other local resources.
- **Export** — Save a copy as Markdown or HTML. On Windows, preview a printout or export a PDF.

</details>

<details>
<summary><strong>Windows keyboard shortcuts</strong></summary>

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

</details>

<details>
<summary><strong>Windows updates and platform support</strong></summary>

Official installers are available for Windows x64. If Microsoft Edge WebView2 is missing, the installer tries to download it. CI also runs checks on macOS and Linux. Native desktop testing and installers for those platforms are still pending.

In official builds from v0.1.1 onward, choose **Settings → About → Update**. LeafNote checks GitHub for the latest stable release, verifies the Tauri update signature, saves your session and drafts, and restarts after installation.

For v0.1.0 or a local build without an update key, use the [Windows installer](https://github.com/Dawnbu/LeafNote/releases/latest). The installer does not carry a Windows Authenticode signature.

</details>

## Run from source

Use Node.js 24, the pnpm version pinned in [package.json](package.json), stable Rust, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Windows development requires the MSVC C++ Build Tools and WebView2.

```bash
git clone https://github.com/Dawnbu/LeafNote.git
cd LeafNote
pnpm install --frozen-lockfile
pnpm tauri dev
```

Use `pnpm tauri dev` for desktop development with filesystem access and native dialogs. For browser-only UI work, run `pnpm dev`.

<details>
<summary><strong>Tests, packaging, and project layout</strong></summary>

```bash
pnpm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium
pnpm test:e2e
pnpm tauri build --ci
```

On Windows, the NSIS installer is written to `src-tauri/target/release/bundle/nsis/`.

**Project layout**

| Path | Contents |
| --- | --- |
| [`src/`](src/) | React and TypeScript UI, session state, Markdown rendering, editing, and navigation |
| [`src-tauri/`](src-tauri/) | Tauri 2 and Rust file access, file watching, search, OS integration, and printing |
| [`tests/`](tests/) | Rendering tests, browser tests, and Windows desktop regression tests |

</details>

## Documentation

[Architecture](docs/Overview.md) · [Application flows](docs/Flow.md) · [Development log](docs/Dev-Log.md) · [Testing and verification](docs/QA.md) · [Windows releases](docs/Release.md)

### Feedback and contributions

To [report an issue](https://github.com/Dawnbu/LeafNote/issues/new), include your LeafNote version, operating system, steps to reproduce, and a small Markdown example you can share. To contribute, branch from `main`, run the relevant tests, and open a pull request targeting `main`.

### License

LeafNote is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.
