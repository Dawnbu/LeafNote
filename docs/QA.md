# Testing and verification

**English** · [简体中文](zh-CN/QA.md) · [Back to README](../README.md)

See [Run from source](../README.md#run-from-source) for prerequisites and setup.

| Coverage | Command |
| --- | --- |
| Markdown extensions, script filtering, Chinese heading anchors, source positions, mixed line endings, and sidebar order | `pnpm test` |
| Access grants, UTF-16 BOM handling, encoding preservation, and conflicting writes | `cargo test --locked --manifest-path src-tauri/Cargo.toml` |
| Day and night paper, language, sidebars, command palette, tab reordering, bookmarks, linked note previews, and responsive outline navigation | `pnpm test:e2e` |
| Windows WebView2 with local workspaces, external files, Markdown rendering, search, images, cross-folder links, conflicts, saving, and session recovery | `node tests/desktop.mjs` |
| Windows installer | `pnpm tauri build --ci` |

For the Windows desktop tests, close any running instance of LeafNote. Build a debug executable with `cargo build --locked --manifest-path src-tauri/Cargo.toml`, start `pnpm dev`, and run `node tests/desktop.mjs` in another terminal. The script creates temporary files and uses a separate test session.

## 0.1.3 development checks

- Verified tab reordering with native HTML drag events blocked, edge scrolling, and synchronization with **Currently open**. The Windows desktop test also checks the order after restart.
- Checked a 17-heading document at three sidebar widths. All 51 jumps highlighted the intended heading. Long headings wrapped without horizontal overflow, and the final section became active at the bottom of the document.

## 0.1.2 Windows checks

- Verified the default sidebar order and restoration of custom ordering.
- Checked that **Close all** respects cancellation and detects unsaved drafts in background tabs after restart.
- Verified that entering edit mode keeps the visible section or the position clicked in the text.

## 0.1.1 Windows checks

- Dragging sidebar sections changed their order and the new order survived a restart. **Currently open** matched the document tabs.
- The pencil button opened live preview from read-only mode. Tables, KaTeX formulas, images, and Mermaid diagrams rendered inline. Clicking a table exposed its Markdown source. Leaving edit mode offered cancel, discard, and save. Saving preserved CRLF line endings.
- Two locally signed Windows x64 NSIS packages exercised the update flow. Tests covered an up-to-date installation, a signature mismatch, failure to save the session, installation, automatic restart, and recovery of unsaved drafts.

## 0.1.0 Windows checks

- Four Vitest tests, two Rust tests, and one Playwright UI test passed.
- WebView2 tests covered two workspaces and an external file, Markdown extensions, relative images, Chinese links containing spaces and `#`, search navigation, conflicting changes on disk, CRLF preservation, and session recovery.
- The Windows x64 NSIS installer was about 7.43 MiB. Testing covered installation, opening documents from the installed app, restoring themes and tabs after a restart, and uninstalling.
- Direct PDF export produced four A4 pages through the system save dialog. Each page was checked for Chinese text, math, code, tables, diagrams, and images. Text extraction returned 2,901 characters.
- With `LEAFNOTE_QA_LARGE=1`, the test workspace contained 10,000 ordinary Markdown files plus documents of about 1 MiB and 5 MiB. On an Intel Core i7-13650HX, the time from entering the filename query to seeing the document heading was about 1.36 s and 4.27 s respectively. The search UI returned to idle about 75 ms after cancellation. These figures describe that machine and workload.

## Platform limitations

- Windows is the release and desktop regression platform. Native file opening, trash behavior, shortcuts, and file watching still need separate verification on macOS and Linux.
- Windows uses WebView2 for direct PDF export. On macOS and Linux, use the print dialog's PDF option where available.
- PDF output defaults to A4. Wide tables and code wrap to the page width. Remote images follow the image setting. Missing or unauthorized local resources appear as placeholders.
- File moves use filesystem renames and can fail across volumes. Deletion uses the platform trash.
