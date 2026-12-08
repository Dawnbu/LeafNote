use crate::files::{self, markdown};
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Hit {
    path: PathBuf,
    title: String,
    line: Option<usize>,
    column: Option<usize>,
    preview: String,
    score: usize,
}

fn fuzzy(text: &str, query: &str) -> Option<usize> {
    if let Some(i) = text.find(query) {
        return Some(i);
    }
    let mut chars = query.chars();
    let mut next = chars.next()?;
    for (i, ch) in text.char_indices() {
        if ch == next {
            if let Some(ch) = chars.next() {
                next = ch;
            } else {
                return Some(1000 + i);
            }
        }
    }
    None
}

fn scan_file(
    path: &Path,
    display: &str,
    query: &str,
    full: bool,
    hits: &mut Vec<Hit>,
    cancel: &AtomicBool,
) {
    let title = path.file_name().unwrap_or_default().to_string_lossy();
    if !full {
        if let Some(score) = fuzzy(&display.to_lowercase(), query) {
            hits.push(Hit {
                path: path.into(),
                title: title.into(),
                line: None,
                column: None,
                preview: display.into(),
                score,
            });
        }
        return;
    }
    let Ok(bytes) = fs::read(path) else { return };
    if cancel.load(Ordering::Relaxed) {
        return;
    }
    let Some(text) = files::search_text(&bytes) else {
        return;
    };
    for (i, line) in text.lines().enumerate() {
        if cancel.load(Ordering::Relaxed) || hits.len() >= 2000 {
            break;
        }
        if let Some(pos) = line.to_lowercase().find(query) {
            let column = line.to_lowercase()[..pos].chars().count();
            let preview = line
                .chars()
                .skip(column.saturating_sub(45))
                .take(170)
                .collect();
            hits.push(Hit {
                path: path.into(),
                title: title.to_string(),
                line: Some(i + 1),
                column: Some(column),
                preview,
                score: 0,
            });
        }
    }
}

pub fn run(
    app: AppHandle,
    id: String,
    query: String,
    full: bool,
    roots: Vec<PathBuf>,
    external: Vec<PathBuf>,
    ignored: Vec<String>,
    cancel: Arc<AtomicBool>,
) {
    let query = query.to_lowercase();
    let mut hits: Vec<Hit> = Vec::new();
    let mut total = 0;
    let mut visited = std::collections::HashSet::new();
    let mut push = |path: &Path, display: &str| {
        if !visited.insert(path.to_owned()) {
            return;
        }
        if !full && hits.len() >= 1000 && total >= 1000 {
            hits.sort_by_key(|hit| hit.score);
            hits.truncate(500);
        }
        scan_file(path, display, &query, full, &mut hits, &cancel);
        if full && hits.len() >= 40 {
            total += hits.len();
            let _ = app.emit(
                "search-batch",
                serde_json::json!({"id": id, "hits": std::mem::take(&mut hits)}),
            );
        } else if !full {
            total = total.max(hits.len());
        }
    };
    for path in external {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        push(&path, &path.to_string_lossy());
    }
    for root in roots {
        let ignore = ignored.clone();
        let walker = ignore::WalkBuilder::new(&root)
            .standard_filters(false)
            .filter_entry(move |entry| {
                entry.depth() == 0
                    || !ignore
                        .iter()
                        .any(|x| x.eq_ignore_ascii_case(&entry.file_name().to_string_lossy()))
            })
            .build();
        for entry in walker.flatten() {
            if cancel.load(Ordering::Relaxed) {
                break;
            }
            if entry.file_type().is_some_and(|kind| kind.is_file()) && markdown(entry.path()) {
                let display = entry
                    .path()
                    .strip_prefix(&root)
                    .unwrap_or(entry.path())
                    .to_string_lossy();
                push(entry.path(), &display);
            }
        }
    }
    let cancelled = cancel.load(Ordering::Relaxed);
    if !cancelled {
        if !full {
            hits.sort_by_key(|hit| hit.score);
            hits.truncate(500);
        }
        let _ = app.emit("search-batch", serde_json::json!({"id": id, "hits": hits}));
    }
    let _ = app.emit(
        "search-done",
        serde_json::json!({"id": id, "cancelled": cancelled}),
    );
}
