use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

const MAX_RECENT_PROJECTS: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectEntry {
    pub id: String,
    pub name: String,
    pub path: String,
    pub video_file_name: Option<String>,
    pub word_count: usize,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedProjectPayload {
    pub path: String,
    pub json: String,
    pub video_exists: bool,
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

fn recent_index_path() -> Result<PathBuf, String> {
    Ok(app_data_root()?.join("recent_projects.json"))
}

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Untitled Project".to_string()
    } else {
        trimmed.to_string()
    }
}

fn read_recent_entries() -> Vec<RecentProjectEntry> {
    let Ok(path) = recent_index_path() else {
        return Vec::new();
    };
    let Ok(raw) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<RecentProjectEntry>>(&raw).unwrap_or_default()
}

fn write_recent_entries(entries: &[RecentProjectEntry]) -> Result<(), String> {
    let path = recent_index_path()?;
    let json = serde_json::to_string_pretty(entries)
        .map_err(|err| format!("Failed to serialize recent projects: {err}"))?;
    fs::write(&path, json).map_err(|err| format!("Failed to write recent_projects.json: {err}"))
}

fn extract_recent_entry(project_path: &Path, parsed: &Value) -> RecentProjectEntry {
    let id = parsed
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();
    let name = parsed
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled Project")
        .to_string();
    let video_file_name = parsed
        .get("videoPath")
        .and_then(|v| v.as_str())
        .and_then(|vp| {
            if vp.trim().is_empty() {
                None
            } else {
                Path::new(vp)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
            }
        });
    let word_count = parsed
        .get("transcript")
        .and_then(|t| t.get("words"))
        .and_then(|w| w.as_array())
        .map(|arr| arr.len())
        .unwrap_or(0);
    let updated_at = parsed
        .get("updatedAt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    RecentProjectEntry {
        id,
        name,
        path: project_path.to_string_lossy().to_string(),
        video_file_name,
        word_count,
        updated_at,
    }
}

fn upsert_recent_entry(project_path: &Path, parsed: &Value) {
    let entry = extract_recent_entry(project_path, parsed);
    let mut entries = read_recent_entries();
    entries.retain(|item| !item.path.eq_ignore_ascii_case(&entry.path));
    entries.insert(0, entry);
    entries.truncate(MAX_RECENT_PROJECTS);
    let _ = write_recent_entries(&entries);
}

fn video_path_exists(parsed: &Value) -> bool {
    match parsed.get("videoPath").and_then(|v| v.as_str()) {
        Some(vp) if !vp.trim().is_empty() => Path::new(vp).is_file(),
        _ => true,
    }
}

fn ensure_capproj_extension(path: PathBuf) -> PathBuf {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) if ext.eq_ignore_ascii_case("capproj") => path,
        _ => path.with_extension("capproj"),
    }
}

#[tauri::command]
pub async fn save_project_as(
    app: AppHandle,
    suggested_name: String,
    json: String,
) -> Result<Option<String>, String> {
    let parsed: Value =
        serde_json::from_str(&json).map_err(|err| format!("Invalid project JSON: {err}"))?;

    let safe_name = sanitize_filename(&suggested_name);
    let selected = app
        .dialog()
        .file()
        .set_title("Save Project As (.capproj)")
        .set_file_name(format!("{safe_name}.capproj"))
        .add_filter("Caption Studio Project", &["capproj"])
        .blocking_save_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let raw_path = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve save path: {err}"))?;
    let path_buf = ensure_capproj_extension(raw_path);

    fs::write(&path_buf, &json).map_err(|err| format!("Failed to write .capproj file: {err}"))?;
    upsert_recent_entry(&path_buf, &parsed);

    Ok(Some(path_buf.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn save_project_to_path(path: String, json: String) -> Result<String, String> {
    let parsed: Value =
        serde_json::from_str(&json).map_err(|err| format!("Invalid project JSON: {err}"))?;

    let path_buf = PathBuf::from(&path);
    if let Some(parent) = path_buf.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Failed to create project directory: {err}"))?;
    }

    fs::write(&path_buf, &json).map_err(|err| format!("Failed to save .capproj file: {err}"))?;
    upsert_recent_entry(&path_buf, &parsed);

    Ok(path_buf.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn open_project_dialog(app: AppHandle) -> Result<Option<LoadedProjectPayload>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Open Project (.capproj)")
        .add_filter("Caption Studio Project", &["capproj"])
        .blocking_pick_file();

    let Some(file_path) = selected else {
        return Ok(None);
    };

    let path_buf = file_path
        .into_path()
        .map_err(|err| format!("Failed to resolve selected project path: {err}"))?;
    let json = fs::read_to_string(&path_buf)
        .map_err(|err| format!("Failed to read .capproj file: {err}"))?;
    let parsed: Value =
        serde_json::from_str(&json).map_err(|err| format!("Invalid .capproj JSON: {err}"))?;

    let video_exists = video_path_exists(&parsed);
    upsert_recent_entry(&path_buf, &parsed);

    Ok(Some(LoadedProjectPayload {
        path: path_buf.to_string_lossy().to_string(),
        json,
        video_exists,
    }))
}

#[tauri::command]
pub async fn open_project_from_path(path: String) -> Result<LoadedProjectPayload, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.is_file() {
        return Err(format!("Project file not found: {path}"));
    }

    let json = fs::read_to_string(&path_buf)
        .map_err(|err| format!("Failed to read .capproj file: {err}"))?;
    let parsed: Value =
        serde_json::from_str(&json).map_err(|err| format!("Invalid .capproj JSON: {err}"))?;

    let video_exists = video_path_exists(&parsed);
    upsert_recent_entry(&path_buf, &parsed);

    Ok(LoadedProjectPayload {
        path: path_buf.to_string_lossy().to_string(),
        json,
        video_exists,
    })
}

#[tauri::command]
pub async fn list_recent_projects() -> Result<Vec<RecentProjectEntry>, String> {
    Ok(read_recent_entries())
}

#[tauri::command]
pub async fn remove_recent_project(path: String) -> Result<Vec<RecentProjectEntry>, String> {
    let mut entries = read_recent_entries();
    entries.retain(|item| !item.path.eq_ignore_ascii_case(&path));
    write_recent_entries(&entries)?;
    Ok(entries)
}

#[tauri::command]
pub async fn rename_project_file(
    path: String,
    new_name: String,
    updated_at: String,
) -> Result<Vec<RecentProjectEntry>, String> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() {
        return Err("Project name cannot be empty.".to_string());
    }

    let path_buf = PathBuf::from(&path);
    let raw = fs::read_to_string(&path_buf)
        .map_err(|err| format!("Failed to read .capproj file: {err}"))?;
    let mut parsed: Value =
        serde_json::from_str(&raw).map_err(|err| format!("Invalid .capproj JSON: {err}"))?;

    if let Some(obj) = parsed.as_object_mut() {
        obj.insert("name".to_string(), Value::String(trimmed.to_string()));
        obj.insert("updatedAt".to_string(), Value::String(updated_at));
    }

    let serialized = serde_json::to_string_pretty(&parsed)
        .map_err(|err| format!("Failed to serialize project: {err}"))?;
    fs::write(&path_buf, serialized)
        .map_err(|err| format!("Failed to write renamed project: {err}"))?;

    upsert_recent_entry(&path_buf, &parsed);
    Ok(read_recent_entries())
}

#[tauri::command]
pub async fn duplicate_project_file(
    src_path: String,
    new_id: String,
    new_name: String,
    timestamp: String,
) -> Result<RecentProjectEntry, String> {
    let src = PathBuf::from(&src_path);
    if !src.is_file() {
        return Err(format!("Source project file not found: {src_path}"));
    }

    let raw =
        fs::read_to_string(&src).map_err(|err| format!("Failed to read source project: {err}"))?;
    let mut parsed: Value =
        serde_json::from_str(&raw).map_err(|err| format!("Invalid .capproj JSON: {err}"))?;

    if let Some(obj) = parsed.as_object_mut() {
        obj.insert("id".to_string(), Value::String(new_id));
        obj.insert("name".to_string(), Value::String(new_name.clone()));
        obj.insert("createdAt".to_string(), Value::String(timestamp.clone()));
        obj.insert("updatedAt".to_string(), Value::String(timestamp));
    }

    let parent = src.parent().unwrap_or_else(|| Path::new("."));
    let safe_base = sanitize_filename(&new_name);
    let mut dest = parent.join(format!("{safe_base}.capproj"));
    let mut counter = 2usize;
    while dest.exists() {
        dest = parent.join(format!("{safe_base} {counter}.capproj"));
        counter += 1;
    }

    let serialized = serde_json::to_string_pretty(&parsed)
        .map_err(|err| format!("Failed to serialize duplicate project: {err}"))?;
    fs::write(&dest, serialized)
        .map_err(|err| format!("Failed to write duplicate project: {err}"))?;

    upsert_recent_entry(&dest, &parsed);
    Ok(extract_recent_entry(&dest, &parsed))
}

#[tauri::command]
pub async fn check_file_exists(path: String) -> Result<bool, String> {
    Ok(Path::new(&path).is_file())
}
