use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

use super::ai_workers::{run_python_worker_streaming, WorkerState};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub id: String,
    pub family: String,
    pub display_name: String,
    pub repo_id: String,
    pub path: String,
    pub expected_size_mb: u64,
    pub disk_size_bytes: u64,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelsStatusPayload {
    pub models_dir: String,
    pub models: Vec<ModelStatus>,
}

struct ModelSpec {
    id: &'static str,
    family: &'static str,
    subdir: &'static str,
    repo_id: &'static str,
    display_name: &'static str,
    expected_size_mb: u64,
    required_files: &'static [&'static str],
    alt_required_any: &'static [&'static [&'static str]],
}

const MODEL_SPECS: &[ModelSpec] = &[
    ModelSpec {
        id: "whisper-small",
        family: "whisper",
        subdir: "whisper/small",
        repo_id: "Systran/faster-whisper-small",
        display_name: "Whisper Small",
        expected_size_mb: 465,
        required_files: &["model.bin", "config.json", "tokenizer.json"],
        alt_required_any: &[],
    },
    ModelSpec {
        id: "whisper-large-v3-turbo",
        family: "whisper",
        subdir: "whisper/large-v3-turbo",
        repo_id: "mobiuslabsgmbh/faster-whisper-large-v3-turbo",
        display_name: "Whisper Large-v3-Turbo",
        expected_size_mb: 1540,
        required_files: &["model.bin", "config.json", "tokenizer.json"],
        alt_required_any: &[],
    },
    ModelSpec {
        id: "whisper-large-v3",
        family: "whisper",
        subdir: "whisper/large-v3",
        repo_id: "Systran/faster-whisper-large-v3",
        display_name: "Whisper Large-v3",
        expected_size_mb: 2950,
        required_files: &["model.bin", "config.json", "tokenizer.json"],
        alt_required_any: &[],
    },
    ModelSpec {
        id: "nllb-200-distilled-600m",
        family: "nllb",
        subdir: "nllb/nllb-200-distilled-600M",
        repo_id: "JustFrederik/nllb-200-distilled-600M-ct2-int8",
        display_name: "NLLB-200 Distilled 600M",
        expected_size_mb: 620,
        required_files: &["model.bin", "config.json"],
        alt_required_any: &[
            &[
                "shared_vocabulary.txt",
                "shared_vocabulary.json",
                "source_vocabulary.txt",
            ],
            &["sentencepiece.bpe.model", "tokenizer.json"],
        ],
    },
    ModelSpec {
        id: "modnet-segmentation",
        family: "segmentation",
        subdir: "segmentation",
        repo_id: "TheEeeeLin/HivisionIDPhotos_matting",
        display_name: "MODNet Portrait Matting",
        expected_size_mb: 25,
        required_files: &["modnet_photographic_portrait_matting.onnx"],
        alt_required_any: &[],
    },
];

pub fn models_root_dir() -> Result<PathBuf, String> {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| "APPDATA environment variable is not set".to_string())?;

    #[cfg(not(target_os = "windows"))]
    let base = std::env::var_os("HOME")
        .map(|h| PathBuf::from(h).join(".config"))
        .ok_or_else(|| "HOME environment variable is not set".to_string())?;

    let dir = base.join("CaptionStudio").join("models");
    fs::create_dir_all(&dir)
        .map_err(|err| format!("Failed to create models directory: {err}"))?;
    Ok(dir)
}

fn dir_size_bytes(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total = total.saturating_add(dir_size_bytes(&p));
            } else if let Ok(meta) = entry.metadata() {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

fn is_spec_installed(dir: &Path, spec: &ModelSpec) -> bool {
    if !dir.is_dir() {
        return false;
    }
    for rel in spec.required_files {
        if !dir.join(rel).is_file() {
            return false;
        }
    }
    for group in spec.alt_required_any {
        if !group.iter().any(|candidate| dir.join(candidate).is_file()) {
            return false;
        }
    }
    true
}

fn collect_models_status() -> Result<ModelsStatusPayload, String> {
    let root = models_root_dir()?;
    let models = MODEL_SPECS
        .iter()
        .map(|spec| {
            let target = root.join(spec.subdir);
            let installed = is_spec_installed(&target, spec);
            let disk_size_bytes = dir_size_bytes(&target);
            ModelStatus {
                id: spec.id.to_string(),
                family: spec.family.to_string(),
                display_name: spec.display_name.to_string(),
                repo_id: spec.repo_id.to_string(),
                path: target.to_string_lossy().to_string(),
                expected_size_mb: spec.expected_size_mb,
                disk_size_bytes,
                installed,
            }
        })
        .collect();

    Ok(ModelsStatusPayload {
        models_dir: root.to_string_lossy().to_string(),
        models,
    })
}

#[tauri::command]
pub async fn list_models() -> Result<ModelsStatusPayload, String> {
    collect_models_status()
}

#[tauri::command]
pub async fn download_model(
    app: AppHandle,
    state: State<'_, WorkerState>,
    model_id: String,
) -> Result<ModelsStatusPayload, String> {
    if !MODEL_SPECS.iter().any(|s| s.id == model_id) {
        return Err(format!("Unknown model id: {model_id}"));
    }

    let models_dir = models_root_dir()?;
    let args = vec![
        "--models-dir".to_string(),
        models_dir.to_string_lossy().to_string(),
        "--model".to_string(),
        model_id,
    ];

    let state_arc = state.active_child.clone();
    tauri::async_runtime::spawn_blocking(move || {
        run_python_worker_streaming(app, state_arc, "download", "download_models.py", args)
    })
    .await
    .map_err(|err| format!("Download task panicked: {err}"))??;

    collect_models_status()
}

#[tauri::command]
pub async fn delete_model(model_id: String) -> Result<ModelsStatusPayload, String> {
    let spec = MODEL_SPECS
        .iter()
        .find(|s| s.id == model_id)
        .ok_or_else(|| format!("Unknown model id: {model_id}"))?;

    let target = models_root_dir()?.join(spec.subdir);
    if target.exists() {
        fs::remove_dir_all(&target)
            .map_err(|err| format!("Failed to remove model directory: {err}"))?;
    }
    collect_models_status()
}
