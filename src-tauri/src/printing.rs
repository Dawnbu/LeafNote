use crate::files::{error, Result};
use tauri::WebviewWindow;
#[cfg(windows)]
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
pub async fn print(
    window: WebviewWindow,
    name: String,
    pdf: bool,
    landscape: bool,
    margin: f64,
) -> Result<bool> {
    use std::os::windows::ffi::OsStrExt;
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, PrintToPdfCompletedHandler};
    use windows_core::{Interface, PCWSTR};

    let output = if pdf {
        let Some(path) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(name)
            .add_filter("PDF", &["pdf"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        Some(path.into_path().map_err(error)?)
    } else {
        None
    };
    let temporary = output
        .as_ref()
        .map(|_| tempfile::tempdir().map_err(error))
        .transpose()?;
    let temporary_path = temporary
        .as_ref()
        .map(|dir| dir.path().join("document.pdf"));
    let input = temporary_path.clone();
    let (sender, receiver) = std::sync::mpsc::channel();
    window
        .with_webview(move |view| {
            let done = sender.clone();
            let result = (|| -> windows_core::Result<()> {
                unsafe {
                    let core = view.controller().CoreWebView2()?;
                    if let Some(path) = input {
                        let settings = view
                            .environment()
                            .cast::<ICoreWebView2Environment6>()?
                            .CreatePrintSettings()?;
                        settings.SetPageWidth(8.2677)?;
                        settings.SetPageHeight(11.6929)?;
                        settings.SetOrientation(if landscape {
                            COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
                        } else {
                            COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
                        })?;
                        let margin = margin.clamp(5.0, 40.0) / 25.4;
                        settings.SetMarginTop(margin)?;
                        settings.SetMarginBottom(margin)?;
                        settings.SetMarginLeft(margin)?;
                        settings.SetMarginRight(margin)?;
                        let wide: Vec<_> = path
                            .as_os_str()
                            .encode_wide()
                            .chain(std::iter::once(0))
                            .collect();
                        let handler =
                            PrintToPdfCompletedHandler::create(Box::new(move |status, success| {
                                let result = status.map_err(error).and_then(|_| {
                                    if success {
                                        Ok(())
                                    } else {
                                        Err("pdf-failed".into())
                                    }
                                });
                                let _ = done.send(result);
                                Ok(())
                            }));
                        core.cast::<ICoreWebView2_7>()?.PrintToPdf(
                            PCWSTR(wide.as_ptr()),
                            &settings,
                            &handler,
                        )?;
                    } else {
                        core.cast::<ICoreWebView2_16>()?
                            .ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER)?;
                        let _ = done.send(Ok(()));
                    }
                }
                Ok(())
            })();
            if let Err(err) = result {
                let _ = sender.send(Err(error(err)));
            }
        })
        .map_err(error)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<bool> {
        receiver
            .recv_timeout(std::time::Duration::from_secs(120))
            .map_err(error)??;
        if let (Some(path), Some(rendered)) = (output, temporary_path) {
            let bytes = std::fs::read(rendered).map_err(error)?;
            crate::files::write_atomic(&path, &bytes, || Ok(()))?;
        }
        drop(temporary);
        Ok(true)
    })
    .await
    .map_err(error)?
}

#[cfg(not(windows))]
pub async fn print(
    window: WebviewWindow,
    _name: String,
    pdf: bool,
    _landscape: bool,
    _margin: f64,
) -> Result<bool> {
    if pdf {
        return Err("pdf-platform".into());
    }
    window.print().map_err(error)?;
    Ok(true)
}
