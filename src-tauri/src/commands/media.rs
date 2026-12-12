use serde::Serialize;
use std::path::Path;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedVideo {
    pub path: String,
    pub file_name: String,
    pub extension: String,
}

#[tauri::command]
pub async fn pick_video_file(app: AppHandle) -> Result<Option<PickedVideo>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Import Video")
        .add_filter("Video Files", &["mp4", "mov", "mkv", "webm"])
        .blocking_pick_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let path_buf = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve selected path: {err}"))?;

    let path_str = path_buf.to_string_lossy().to_string();
    let file_name = Path::new(&path_buf)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path_str.clone());
    let extension = Path::new(&path_buf)
        .extension()
        .map(|ext| ext.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    Ok(Some(PickedVideo {
        path: path_str,
        file_name,
        extension,
    }))
}
