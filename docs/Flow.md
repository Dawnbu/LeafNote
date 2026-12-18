# Application flows

**English** · [简体中文](zh-CN/Flow.md) · [Back to README](../README.md)

## Open a folder or file

The native picker returns a path. Rust normalizes it and records the access grant. Zustand adds the folder as a workspace and the sidebar loads its immediate children. Expanding a folder loads the next level. Opening an individual file creates a document and a tab without adding its parent as a workspace.

## Read and navigate

The Markdown worker turns the file contents into HTML, headings, and source line numbers. The reader resolves relative paths from the source document and loads images and diagrams. The outline and the reader share heading anchors for navigation and position tracking.

## Edit and save

CodeMirror updates the draft, which feeds the preview. Before saving, Rust compares the current file revision with the revision LeafNote opened. If they match, it writes a temporary file and replaces the original. If the disk version has changed, LeafNote keeps the draft and presents conflict resolution options.

## Search across workspaces

The search command or keyboard shortcut starts a cancellable Rust task. The interface receives results in batches. Selecting a match opens the corresponding tab and jumps to the source line.

## Print and export

LeafNote renders the current draft and waits for local images, formulas, and diagrams before exporting HTML or opening the platform print view. On Windows, direct PDF export uses WebView2. Print preview has a separate entry point.

See [Architecture](Overview.md) for the components involved.
