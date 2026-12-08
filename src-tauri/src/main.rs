#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod files;
mod printing;
mod search;

use files::{canonical, error, markdown, Grants, Result};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct AppState {
    data: PathBuf,
    grants: Mutex<Grants>,
    saves: Mutex<()>,
    watcher: Mutex<(RecommendedWatcher, HashSet<PathBuf>)>,
    search: Mutex<HashMap<String, Arc<AtomicBool>>>,
    incoming: Mutex<Vec<Opened>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Opened {
    path: PathBuf,
    title: String,
    directory: bool,
}

fn accept(state: &AppState, paths: Vec<PathBuf>) -> Result<Vec<Opened>> {
    let mut output = Vec::new();
    let mut grants = state.grants.lock().unwrap();
    for candidate in paths {
        let Ok(path) = canonical(candidate) else {
            continue;
        };
        let directory = path.is_dir();
        if !directory && (!path.is_file() || !markdown(&path)) {
            continue;
        }
        let list = if directory {
            &mut grants.roots
        } else {
            &mut grants.files
        };
        if !list.contains(&path) {
            list.push(path.clone());
        }
        output.push(Opened {
            title: path
                .file_name()
                .unwrap_or(path.as_os_str())
                .to_string_lossy()
                .into(),
            path,
            directory,
        });
    }
    files::write_json(&state.data.join("grants.json"), &*grants)?;
    Ok(output)
}

#[tauri::command]
async fn pick(
    window: WebviewWindow,
    state: State<'_, AppState>,
    directory: bool,
) -> Result<Vec<Opened>> {
    let dialog = window.dialog().file().set_parent(&window);
    let paths = if directory {
        dialog.blocking_pick_folder().into_iter().collect()
    } else {
        dialog
            .add_filter("Markdown", &["md", "markdown"])
            .blocking_pick_files()
            .unwrap_or_default()
    };
    accept(
        &state,
        paths
            .into_iter()
            .filter_map(|p| p.into_path().ok())
            .collect(),
    )
}

#[tauri::command]
fn incoming(state: State<AppState>) -> Vec<Opened> {
    std::mem::take(&mut *state.incoming.lock().unwrap())
}

fn deliver(app: &AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }
    let state = app.state::<AppState>();
    if let Ok(opened) = accept(&state, paths) {
        state.incoming.lock().unwrap().extend(opened);
        let _ = app.emit("incoming", ());
    }
}

#[tauri::command]
async fn list_directory(
    state: State<'_, AppState>,
    path: PathBuf,
    ignored: Vec<String>,
) -> Result<Vec<files::Entry>> {
    let path = state.grants.lock().unwrap().check(path)?;
    files::list(&path, &ignored)
}

#[tauri::command]
async fn read_document(
    state: State<'_, AppState>,
    path: PathBuf,
    encoding: Option<String>,
) -> Result<files::Document> {
    let path = state.grants.lock().unwrap().check(path)?;
    files::read(path, encoding.as_deref())
}

#[tauri::command]
async fn save_document(
    state: State<'_, AppState>,
    path: PathBuf,
    text: String,
    revision: String,
    encoding: String,
) -> Result<files::Document> {
    let _save = state.saves.lock().unwrap();
    let path = state.grants.lock().unwrap().check(path)?;
    files::save(path, &text, &revision, &encoding)
}

fn local_target(source: &Path, reference: &str) -> Result<PathBuf> {
    let path = PathBuf::from(reference);
    if path.is_absolute() {
        Ok(path)
    } else {
        Ok(source.parent().ok_or("invalid-path")?.join(path))
    }
}

#[tauri::command]
async fn resolve_link(
    state: State<'_, AppState>,
    source: PathBuf,
    reference: String,
) -> Result<PathBuf> {
    let grants = state.grants.lock().unwrap();
    let source = grants.check(source)?;
    let target = grants.check(local_target(&source, &reference)?)?;
    if !markdown(&target) || !target.is_file() {
        return Err("not-markdown".into());
    }
    Ok(target)
}

#[tauri::command]
async fn read_image(
    state: State<'_, AppState>,
    source: PathBuf,
    reference: String,
) -> Result<tauri::ipc::Response> {
    let target = {
        let grants = state.grants.lock().unwrap();
        let source = grants.check(source)?;
        grants.check(local_target(&source, &reference)?)?
    };
    let mime = mime_guess::from_path(&target).first_raw().unwrap_or("");
    if ![
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/bmp",
        "image/webp",
        "image/avif",
        "image/svg+xml",
        "image/x-icon",
        "image/vnd.microsoft.icon",
    ]
    .contains(&mime)
    {
        return Err("unsupported-image".into());
    }
    if fs::metadata(&target).map_err(error)?.len() > 40 * 1024 * 1024 {
        return Err("image-too-large".into());
    }
    let mut bytes = mime.as_bytes().to_vec();
    bytes.push(0);
    bytes.extend(fs::read(target).map_err(error)?);
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
async fn watch_paths(state: State<'_, AppState>, paths: Vec<PathBuf>) -> Result<()> {
    let grants = state.grants.lock().unwrap();
    let desired: HashSet<_> = paths
        .into_iter()
        .filter_map(|path| {
            let exact_file = grants.files.contains(&path);
            let checked = grants
                .check(&path)
                .ok()
                .or_else(|| exact_file.then_some(path))?;
            if checked.is_dir() {
                Some(checked)
            } else {
                Some(checked.parent()?.to_owned())
            }
        })
        .collect();
    let (watcher, active) = &mut *state.watcher.lock().unwrap();
    for path in active.difference(&desired) {
        let _ = watcher.unwatch(path);
    }
    active.retain(|p| desired.contains(p));
    for path in desired {
        if !active.contains(&path) && watcher.watch(&path, RecursiveMode::NonRecursive).is_ok() {
            active.insert(path);
        }
    }
    Ok(())
}

#[tauri::command]
async fn mutate_file(
    state: State<'_, AppState>,
    action: String,
    path: PathBuf,
    target: Option<PathBuf>,
) -> Result<Option<PathBuf>> {
    let _save = state.saves.lock().unwrap();
    let mut grants = state.grants.lock().unwrap();
    match action.as_str() {
        "new-file" | "new-directory" => {
            let path = grants.target(&path)?;
            if action == "new-file" {
                if !markdown(&path) {
                    return Err("not-markdown".into());
                }
                fs::OpenOptions::new()
                    .create_new(true)
                    .write(true)
                    .open(&path)
                    .map_err(error)?;
            } else {
                fs::create_dir(&path).map_err(error)?;
            }
            Ok(Some(canonical(path)?))
        }
        "move" | "trash" => {
            let source = grants.check(path)?;
            if grants.roots.iter().any(|root| root.starts_with(&source)) {
                return Err("workspace-root".into());
            }
            let result = if action == "move" {
                let dest = grants.target(&target.ok_or("invalid-path")?)?;
                fs::rename(&source, &dest).map_err(error)?;
                Some(canonical(dest)?)
            } else {
                trash::delete(&source).map_err(error)?;
                None
            };
            let mut revised = Vec::new();
            for file in grants.files.drain(..) {
                if let Ok(suffix) = file.strip_prefix(&source) {
                    if let Some(dest) = &result {
                        revised.push(if suffix.as_os_str().is_empty() {
                            dest.clone()
                        } else {
                            dest.join(suffix)
                        });
                    }
                } else {
                    revised.push(file);
                }
            }
            grants.files = revised;
            files::write_json(&state.data.join("grants.json"), &*grants)?;
            Ok(result)
        }
        _ => Err("invalid-action".into()),
    }
}

#[tauri::command]
async fn reveal(app: AppHandle, state: State<'_, AppState>, path: PathBuf) -> Result<()> {
    app.opener()
        .reveal_item_in_dir(state.grants.lock().unwrap().check(path)?)
        .map_err(error)
}
#[tauri::command]
async fn open_url(app: AppHandle, url: String) -> Result<()> {
    let parsed = tauri::Url::parse(&url).map_err(error)?;
    if !["https", "http", "mailto"].contains(&parsed.scheme()) {
        return Err("unsafe-link".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(error)
}

#[tauri::command]
async fn start_search(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    query: String,
    full: bool,
    roots: Vec<PathBuf>,
    external: Vec<PathBuf>,
    ignored: Vec<String>,
) -> Result<()> {
    let (roots, external) = {
        let grants = state.grants.lock().unwrap();
        let roots = roots
            .into_iter()
            .filter_map(|root| canonical(root).ok())
            .filter(|root| grants.roots.contains(root))
            .collect();
        let external = external
            .into_iter()
            .filter_map(|file| grants.check(file).ok())
            .filter(|p| markdown(p))
            .collect();
        (roots, external)
    };
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut search = state.search.lock().unwrap();
        if search.len() >= 16 {
            return Err("too-many-searches".into());
        }
        if let Some(old) = search.insert(id.clone(), flag.clone()) {
            old.store(true, Ordering::Relaxed);
        }
    }
    tauri::async_runtime::spawn_blocking(move || {
        search::run(
            app.clone(),
            id.clone(),
            query,
            full,
            roots,
            external,
            ignored,
            flag,
        );
        app.state::<AppState>().search.lock().unwrap().remove(&id);
    });
    Ok(())
}
#[tauri::command]
fn cancel_search(state: State<AppState>, id: String) {
    if let Some(flag) = state.search.lock().unwrap().get(&id) {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
async fn load_session(state: State<'_, AppState>) -> Result<Value> {
    Ok(files::read_json(&state.data.join("session.json")))
}
#[tauri::command]
async fn store_session(state: State<'_, AppState>, session: Value) -> Result<()> {
    let _save = state.saves.lock().unwrap();
    files::write_json(&state.data.join("session.json"), &session)
}

#[tauri::command]
async fn import_settings(window: WebviewWindow) -> Result<Option<Value>> {
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("JSON", &["json"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = path.into_path().map_err(error)?;
    if fs::metadata(&path).map_err(error)?.len() > 256 * 1024 {
        return Err("file-too-large".into());
    }
    let value = serde_json::from_slice(&fs::read(path).map_err(error)?).map_err(error)?;
    Ok(Some(value))
}

#[tauri::command]
async fn export_text(
    window: WebviewWindow,
    name: String,
    kind: String,
    text: String,
) -> Result<bool> {
    let (label, ext) = match kind.as_str() {
        "markdown" => ("Markdown", "md"),
        "html" => ("HTML", "html"),
        "settings" => ("JSON", "json"),
        _ => return Err("invalid-format".into()),
    };
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(name)
        .add_filter(label, &[ext])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    files::write_atomic(
        &path.into_path().map_err(error)?,
        text.as_bytes(),
        || Ok(()),
    )?;
    Ok(true)
}

#[tauri::command]
async fn print_document(
    window: WebviewWindow,
    name: String,
    pdf: bool,
    landscape: bool,
    margin: f64,
) -> Result<bool> {
    printing::print(window, name, pdf, landscape, margin).await
}

fn arguments(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| cwd.join(a))
        .collect()
}

#[tauri::command]
fn updater_available(app: AppHandle) -> bool {
    cfg!(target_os = "windows")
        && app
            .config()
            .plugins
            .0
            .get("updater")
            .and_then(|config| config.get("pubkey"))
            .and_then(|key| key.as_str())
            .is_some_and(|key| !key.trim().is_empty())
}

fn main() {
    let builder =
        tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            deliver(app, arguments(args, Path::new(&cwd)));
        }));
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            #[cfg(debug_assertions)]
            let data = std::env::var_os("LEAFNOTE_TEST_DATA")
                .map(PathBuf::from)
                .unwrap_or(data);
            fs::create_dir_all(&data)?;
            let grants = files::read_json(&data.join("grants.json"));
            let (sender, receiver) = std::sync::mpsc::channel::<notify::Result<notify::Event>>();
            let watcher = notify::recommended_watcher(move |event| {
                let _ = sender.send(event);
            })?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                while let Ok(first) = receiver.recv() {
                    let mut changed = HashSet::new();
                    let end = std::time::Instant::now() + Duration::from_millis(160);
                    for event in std::iter::once(first)
                        .chain(std::iter::from_fn(|| receiver.recv_deadline_compat(end)))
                    {
                        if let Ok(event) = event {
                            if !matches!(event.kind, notify::EventKind::Access(_)) {
                                changed.extend(event.paths);
                            }
                        }
                    }
                    if !changed.is_empty() {
                        let _ = handle.emit("files-changed", changed);
                    }
                }
            });
            app.manage(AppState {
                data,
                grants: Mutex::new(grants),
                saves: Mutex::new(()),
                watcher: Mutex::new((watcher, HashSet::new())),
                search: Mutex::new(HashMap::new()),
                incoming: Mutex::new(Vec::new()),
            });
            let cwd = std::env::current_dir()?;
            deliver(app.handle(), arguments(std::env::args(), &cwd));
            if let Some(window) = app.get_webview_window("main") {
                let handle = app.handle().clone();
                window.on_webview_event(move |event| {
                    if let tauri::WebviewEvent::DragDrop(tauri::DragDropEvent::Drop {
                        paths, ..
                    }) = event
                    {
                        deliver(&handle, paths.clone());
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pick,
            incoming,
            list_directory,
            read_document,
            save_document,
            resolve_link,
            read_image,
            watch_paths,
            mutate_file,
            reveal,
            open_url,
            start_search,
            cancel_search,
            load_session,
            store_session,
            import_settings,
            export_text,
            print_document,
            updater_available
        ])
        .build(tauri::generate_context!())
        .expect("failed to initialize LeafNote")
        .run(|app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                deliver(
                    app,
                    urls.into_iter()
                        .filter_map(|url| url.to_file_path().ok())
                        .collect(),
                );
            }
            let _ = app;
        });
}
trait Deadline<T> {
    fn recv_deadline_compat(&self, end: std::time::Instant) -> Option<T>;
}
impl<T> Deadline<T> for std::sync::mpsc::Receiver<T> {
    fn recv_deadline_compat(&self, end: std::time::Instant) -> Option<T> {
        self.recv_timeout(end.checked_duration_since(std::time::Instant::now())?)
            .ok()
    }
}
