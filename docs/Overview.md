# LeafNote architecture

**English** · [简体中文](zh-CN/Overview.md) · [Back to README](../README.md)

LeafNote is a Tauri 2 desktop application. React manages the interface in a WebView. Rust handles local files, access grants, file watching, search, printing, and settings storage.

The three-pane layout follows the [original design reference](leafnote-design.png).

| Component | Responsibilities |
| --- | --- |
| App, Sidebar, and DocumentView | Workspaces, tabs, reading modes, layout, the document outline, and context menus |
| Zustand session store | Workspaces, open documents, tabs, day and night paper colors, favorites, bookmarks, and reading positions |
| Markdown worker | Parse and sanitize Markdown with unified, generate HTML, source positions, and heading anchors together, cache results, and load syntax highlighting on demand |
| Reader | Resolve links, load authorized images and embeds relative to the document, and render Mermaid diagrams as they approach the viewport |
| Editor | Provide CodeMirror 6 editing, search and replace, live preview, source and split views, and line-ending preservation |
| Rust file service | Normalize paths, check access, verify revisions before saving, run asynchronous searches, and combine file events from `notify` |
| Export | Reuse the rendered document, resolve local resources, apply print layouts, and generate PDFs with WebView2 on Windows |

## Adding a language

1. Copy [the English catalog](../src/i18n/en.ts) into a new file in `src/i18n/`. Translate the values, keeping keys and placeholders such as `{title}` intact. Missing messages fall back to English. For CodeMirror, see the optional `phrases` map in [the Chinese catalog](../src/i18n/zh.ts).
2. Import the catalog in [the language registry](../src/i18n/index.ts) and add an entry such as `fr: locale('Français', 'fr', fr)`. The key is saved in the session. The language selector in Settings reads this registry.
3. Run `pnpm test` and `pnpm test:e2e`. Check the new language in Settings and in the editor's search panel.

## Local data

LeafNote keeps two independently versioned files in the application data directory.

- `session.json` stores settings, open tabs, expanded folders, reading positions, bookmarks, and drafts.
- `grants.json` records the paths authorized by the native file picker, drag and drop, or startup arguments. Rust checks these grants when the interface requests a read or write.

See [Application flows](Flow.md) for the steps behind opening, reading, and saving a document.
