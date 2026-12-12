use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};

use super::model_manager::models_root_dir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
pub struct WorkerState {
    pub active_child: Arc<Mutex<Option<Child>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkerProgressEvent {
    pub job_type: String,
    pub stage: String,
    pub progress: u32,
    pub message: Option<String>,
    pub model_id: Option<String>,
    pub device: Option<String>,
    pub error: Option<String>,
}

fn unique_temp_path(prefix: &str, ext: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("captionstudio_{prefix}_{nanos}.{ext}"))
}

fn resolve_python_executable() -> String {
    let candidates = [
        PathBuf::from(".venv/Scripts/python.exe"),
        PathBuf::from("../.venv/Scripts/python.exe"),
        PathBuf::from("venv/Scripts/python.exe"),
        PathBuf::from("../venv/Scripts/python.exe"),
        PathBuf::from("python-workers/.venv/Scripts/python.exe"),
    ];

    for candidate in candidates {
        if candidate.is_file() {
            return candidate.to_string_lossy().to_string();
        }
    }

    "python".to_string()
}

fn resolve_worker_script(script_name: &str) -> Result<PathBuf, String> {
    let mut candidates = vec![
        PathBuf::from("python-workers").join(script_name),
        PathBuf::from("..").join("python-workers").join(script_name),
    ];

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("python-workers").join(script_name));
            candidates.push(exe_dir.join("resources").join("python-workers").join(script_name));
        }
    }

    for candidate in candidates {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }

    Err(format!(
        "Python worker script '{script_name}' not found under python-workers/."
    ))
}

pub fn run_python_worker_streaming(
    app: AppHandle,
    active_child: Arc<Mutex<Option<Child>>>,
    job_type: &str,
    script_name: &str,
    args: Vec<String>,
) -> Result<(), String> {
    // Reject concurrent worker execution to enforce zero overlapping VRAM/RAM usage
    {
        let guard = active_child
            .lock()
            .map_err(|_| "Worker state lock poisoned".to_string())?;
        if guard.is_some() {
            return Err("Another AI worker is already running. Wait or cancel it first.".to_string());
        }
    }

    let script_path = resolve_worker_script(script_name)?;
    let python_bin = resolve_python_executable();

    let mut cmd = Command::new(&python_bin);
    cmd.arg("-u")
        .arg(&script_path)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|err| {
        format!(
            "Failed to spawn Python worker ({python_bin} {}): {err}",
            script_path.display()
        )
    })?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to capture worker stdout".to_string())?;
    let stderr = child.stderr.take();

    {
        let mut guard = active_child
            .lock()
            .map_err(|_| "Worker state lock poisoned".to_string())?;
        *guard = Some(child);
    }

    let stderr_handle = std::thread::spawn(move || {
        let mut buf = String::new();
        if let Some(err_stream) = stderr {
            let reader = BufReader::new(err_stream);
            for line in reader.lines().map_while(Result::ok) {
                if !buf.is_empty() {
                    buf.push('\n');
                }
                buf.push_str(&line);
            }
        }
        buf
    });

    let mut last_error: Option<String> = None;
    let reader = BufReader::new(stdout);
    for line in reader.lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(parsed) = serde_json::from_str::<Value>(trimmed) {
            let stage = parsed
                .get("stage")
                .and_then(|v| v.as_str())
                .unwrap_or("working")
                .to_string();
            let progress = parsed
                .get("progress")
                .and_then(|v| v.as_u64())
                .unwrap_or(0)
                .min(100) as u32;
            let message = parsed
                .get("message")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let model_id = parsed
                .get("modelId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let device = parsed
                .get("device")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let error = parsed
                .get("error")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if let Some(ref e) = error {
                last_error = Some(e.clone());
            }

            let _ = app.emit(
                "ai-worker-progress",
                WorkerProgressEvent {
                    job_type: job_type.to_string(),
                    stage,
                    progress,
                    message,
                    model_id,
                    device,
                    error,
                },
            );
        }
    }

    let status = {
        let mut guard = active_child
            .lock()
            .map_err(|_| "Worker state lock poisoned".to_string())?;
        if let Some(mut c) = guard.take() {
            Some(c.wait().map_err(|err| format!("Failed waiting for worker: {err}"))?)
        } else {
            None
        }
    };

    let stderr_output = stderr_handle.join().unwrap_or_default();

    match status {
        Some(exit) if exit.success() => Ok(()),
        Some(exit) => {
            let trimmed_stderr = stderr_output.trim();
            let detail = match (last_error, trimmed_stderr.is_empty()) {
                (Some(err), false) if !err.contains(trimmed_stderr) => {
                    format!("{err}\n{trimmed_stderr}")
                }
                (Some(err), _) => err,
                (None, false) => trimmed_stderr.to_string(),
                (None, true) => format!("Worker exited with status {exit}"),
            };
            Err(detail)
        }
        None => Err("Worker was cancelled.".to_string()),
    }
}

fn has_installed_whisper_model(models_dir: &std::path::Path) -> bool {
    let whisper_root = models_dir.join("whisper");
    if !whisper_root.is_dir() {
        return false;
    }
    if let Ok(entries) = fs::read_dir(&whisper_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && path.join("model.bin").is_file() {
                return true;
            }
        }
    }
    false
}

#[tauri::command]
pub async fn run_transcription(
    app: AppHandle,
    state: State<'_, WorkerState>,
    video_path: String,
    model: String,
    lang: String,
    device: String,
) -> Result<Value, String> {
    let models_dir = models_root_dir()?;
    if !has_installed_whisper_model(&models_dir) {
        return Err(
            "No Whisper model found in %APPDATA%/CaptionStudio/models/whisper/. Download a model first from the Models manager."
                .to_string(),
        );
    }
    let out_path = unique_temp_path("transcript", "json");

    let args = vec![
        "--video".to_string(),
        video_path,
        "--model".to_string(),
        model,
        "--lang".to_string(),
        lang,
        "--device".to_string(),
        device,
        "--models-dir".to_string(),
        models_dir.to_string_lossy().to_string(),
        "--out".to_string(),
        out_path.to_string_lossy().to_string(),
    ];

    let state_arc = state.active_child.clone();
    let run_result = tauri::async_runtime::spawn_blocking(move || {
        run_python_worker_streaming(app, state_arc, "transcribe", "transcribe_worker.py", args)
    })
    .await
    .map_err(|err| format!("Transcription task panicked: {err}"))?;

    if let Err(err) = run_result {
        let _ = fs::remove_file(&out_path);
        return Err(err);
    }

    let raw = fs::read_to_string(&out_path)
        .map_err(|err| format!("Failed to read transcription output: {err}"))?;
    let _ = fs::remove_file(&out_path);

    serde_json::from_str::<Value>(&raw)
        .map_err(|err| format!("Failed to parse transcription JSON: {err}"))
}

#[tauri::command]
pub async fn run_translation(
    app: AppHandle,
    state: State<'_, WorkerState>,
    transcript_json: Value,
    src: String,
    tgt: String,
    bilingual: bool,
    device: String,
) -> Result<Value, String> {
    let models_dir = models_root_dir()?;
    let in_path = unique_temp_path("translate_in", "json");
    let out_path = unique_temp_path("translate_out", "json");

    let serialized = serde_json::to_string(&transcript_json)
        .map_err(|err| format!("Failed to serialize transcript: {err}"))?;
    fs::write(&in_path, serialized)
        .map_err(|err| format!("Failed to write temp transcript file: {err}"))?;

    let mut args = vec![
        "--transcript".to_string(),
        in_path.to_string_lossy().to_string(),
        "--src".to_string(),
        src,
        "--tgt".to_string(),
        tgt,
        "--device".to_string(),
        device,
        "--models-dir".to_string(),
        models_dir.to_string_lossy().to_string(),
        "--out".to_string(),
        out_path.to_string_lossy().to_string(),
    ];
    if bilingual {
        args.push("--bilingual".to_string());
    }

    let state_arc = state.active_child.clone();
    let run_result = tauri::async_runtime::spawn_blocking(move || {
        run_python_worker_streaming(app, state_arc, "translate", "translate_worker.py", args)
    })
    .await
    .map_err(|err| format!("Translation task panicked: {err}"))?;

    let _ = fs::remove_file(&in_path);

    if let Err(err) = run_result {
        let _ = fs::remove_file(&out_path);
        return Err(err);
    }

    let raw = fs::read_to_string(&out_path)
        .map_err(|err| format!("Failed to read translation output: {err}"))?;
    let _ = fs::remove_file(&out_path);

    serde_json::from_str::<Value>(&raw)
        .map_err(|err| format!("Failed to parse translation JSON: {err}"))
}

#[tauri::command]
pub async fn run_segmentation(
    app: AppHandle,
    state: State<'_, WorkerState>,
    video_path: String,
    device: String,
    force: Option<bool>,
) -> Result<Value, String> {
    let models_dir = models_root_dir()?;
    let out_path = unique_temp_path("segment", "json");

    let mut args = vec![
        "--video".to_string(),
        video_path,
        "--device".to_string(),
        device,
        "--models-dir".to_string(),
        models_dir.to_string_lossy().to_string(),
        "--out".to_string(),
        out_path.to_string_lossy().to_string(),
    ];
    if force.unwrap_or(false) {
        args.push("--force".to_string());
    }

    let state_arc = state.active_child.clone();
    let run_result = tauri::async_runtime::spawn_blocking(move || {
        run_python_worker_streaming(app, state_arc, "segment", "segment_worker.py", args)
    })
    .await
    .map_err(|err| format!("Segmentation task panicked: {err}"))?;

    if let Err(err) = run_result {
        let _ = fs::remove_file(&out_path);
        return Err(err);
    }

    let raw = fs::read_to_string(&out_path)
        .map_err(|err| format!("Failed to read segmentation output: {err}"))?;
    let _ = fs::remove_file(&out_path);

    serde_json::from_str::<Value>(&raw)
        .map_err(|err| format!("Failed to parse segmentation JSON: {err}"))
}

#[tauri::command]
pub async fn cancel_ai_worker(state: State<'_, WorkerState>) -> Result<bool, String> {
    let mut guard = state
        .active_child
        .lock()
        .map_err(|_| "Worker state lock poisoned".to_string())?;
    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
        return Ok(true);
    }
    Ok(false)
}
