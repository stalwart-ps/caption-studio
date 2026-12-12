use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomFontInfo {
    pub family: String,
    pub file_name: String,
    pub path: String,
    pub format: String,
}

fn app_data_root() -> Result<PathBuf, String> {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| "APPDATA environment variable is not set".to_string())?;

    #[cfg(not(target_os = "windows"))]
    let base = std::env::var_os("HOME")
        .map(|h| PathBuf::from(h).join(".config"))
        .ok_or_else(|| "HOME environment variable is not set".to_string())?;

    let root = base.join("CaptionStudio");
    fs::create_dir_all(&root)
        .map_err(|err| format!("Failed to create CaptionStudio data directory: {err}"))?;
    Ok(root)
}

fn presets_dir() -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("presets");
    fs::create_dir_all(&dir)
        .map_err(|err| format!("Failed to create presets directory: {err}"))?;
    Ok(dir)
}

fn fonts_dir() -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("fonts");
    fs::create_dir_all(&dir)
        .map_err(|err| format!("Failed to create fonts directory: {err}"))?;
    Ok(dir)
}

fn sanitize_id(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('-');
    if trimmed.is_empty() {
        "custom-preset".to_string()
    } else {
        trimmed.to_string()
    }
}

fn font_family_from_filename(file_name: &str) -> String {
    let stem = Path::new(file_name)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| file_name.to_string());
    stem.replace(['_', '-'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[tauri::command]
pub async fn list_custom_presets() -> Result<Vec<String>, String> {
    let dir = presets_dir()?;
    let mut results = Vec::new();
    let entries =
        fs::read_dir(&dir).map_err(|err| format!("Failed to read presets directory: {err}"))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            if let Ok(content) = fs::read_to_string(&path) {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    results.push(content);
                }
            }
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn save_custom_preset(id: String, json: String) -> Result<String, String> {
    // Validate JSON syntax before persisting
    serde_json::from_str::<serde_json::Value>(&json)
        .map_err(|err| format!("Invalid preset JSON: {err}"))?;

    let safe_id = sanitize_id(&id);
    let path = presets_dir()?.join(format!("{safe_id}.json"));
    fs::write(&path, json).map_err(|err| format!("Failed to write preset file: {err}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn delete_custom_preset(id: String) -> Result<(), String> {
    let safe_id = sanitize_id(&id);
    let path = presets_dir()?.join(format!("{safe_id}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|err| format!("Failed to delete preset file: {err}"))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn import_preset_json(app: AppHandle) -> Result<Option<String>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Import Caption Preset (.json)")
        .add_filter("Preset JSON", &["json"])
        .blocking_pick_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let path_buf = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve selected preset path: {err}"))?;
    let content = fs::read_to_string(&path_buf)
        .map_err(|err| format!("Failed to read preset JSON file: {err}"))?;

    let parsed: serde_json::Value =
        serde_json::from_str(&content).map_err(|err| format!("Invalid preset JSON: {err}"))?;

    let raw_id = parsed
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("imported-preset");
    let safe_id = sanitize_id(raw_id);
    let dest = presets_dir()?.join(format!("{safe_id}.json"));
    fs::write(&dest, &content).map_err(|err| format!("Failed to copy preset into AppData: {err}"))?;

    Ok(Some(content))
}

#[tauri::command]
pub async fn export_preset_json(
    app: AppHandle,
    suggested_name: String,
    json: String,
) -> Result<Option<String>, String> {
    serde_json::from_str::<serde_json::Value>(&json)
        .map_err(|err| format!("Invalid preset JSON: {err}"))?;

    let safe_name = sanitize_id(&suggested_name);
    let selected = app
        .dialog()
        .file()
        .set_title("Export Caption Preset (.json)")
        .set_file_name(format!("{safe_name}.json"))
        .add_filter("Preset JSON", &["json"])
        .blocking_save_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let path_buf = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve save path: {err}"))?;
    fs::write(&path_buf, json).map_err(|err| format!("Failed to export preset JSON: {err}"))?;

    Ok(Some(path_buf.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn list_custom_fonts() -> Result<Vec<CustomFontInfo>, String> {
    let dir = fonts_dir()?;
    let mut results = Vec::new();
    let entries =
        fs::read_dir(&dir).map_err(|err| format!("Failed to read fonts directory: {err}"))?;

    for entry in entries.flatten() {
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if matches!(ext.as_str(), "ttf" | "otf" | "woff2" | "woff") {
            let file_name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            results.push(CustomFontInfo {
                family: font_family_from_filename(&file_name),
                file_name,
                path: path.to_string_lossy().to_string(),
                format: ext,
            });
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn import_custom_font(app: AppHandle) -> Result<Option<CustomFontInfo>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Import Font (.ttf, .otf, .woff2)")
        .add_filter("Font Files", &["ttf", "otf", "woff2", "woff"])
        .blocking_pick_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let src = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve selected font path: {err}"))?;
    let file_name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Selected font has no file name".to_string())?;
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "ttf" | "otf" | "woff2" | "woff") {
        return Err(format!("Unsupported font format: .{ext}"));
    }

    let dest = fonts_dir()?.join(&file_name);
    fs::copy(&src, &dest).map_err(|err| format!("Failed to copy font into AppData: {err}"))?;

    Ok(Some(CustomFontInfo {
        family: font_family_from_filename(&file_name),
        file_name,
        path: dest.to_string_lossy().to_string(),
        format: ext,
    }))
}
