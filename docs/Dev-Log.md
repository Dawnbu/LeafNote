# Development log

**English** · [简体中文](zh-CN/Dev-Log.md) · [Back to README](../README.md)

## 0.1.3 (in development)

- Replaced native tab dragging with pointer events. An insertion marker shows where the tab will land, and the tab strip scrolls when the pointer reaches either edge.
- Aligned headings at the same outline depth and let long titles wrap as the sidebar changes width. Fixed the active heading when several sections share the same end-of-document scroll position.

## 0.1.2

- Moved **Currently open** to the top of the sidebar by default and added **Close all**. The close flow checks for unsaved changes, including drafts in background tabs restored from a previous session.
- Kept the reading position when entering edit mode. LeafNote uses the selected text or the visible paragraph to locate the source.

## 0.1.1

- Added signed updates for official Windows builds through GitHub Releases.
- Made sidebar sections reorderable and replaced the recent reading list with **Currently open**.
- Added a pencil button to switch between reading and editing, with inline Markdown previews and a prompt for unsaved changes.

## 0.1.0

- Adopted the LeafNote name and a three-pane layout with a muted palette and native window controls.
- Separated workspaces from external files. Canonical paths identify documents. The file tree loads expanded folders on demand and renders only the visible portion of large directories.
- Unified Markdown processing so the reader and outline share anchors. Configured Vite to use worker-compatible exports for HTML entity and math parsing.
- Added revision checks before saving, preserved encodings and line endings, and exposed conflicts when files change on disk.
- Packaged Windows builds with a per-user NSIS installer and the WebView2 bootstrapper. LeafNote uses the installed system runtime when available.
