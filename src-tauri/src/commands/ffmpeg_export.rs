use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct FfmpegSession {
    child: Child,
    stdin: Option<ChildStdin>,
    stderr_thread: Option<JoinHandle<String>>,
    output_path: String,
    expected_frame_bytes: usize,
    frames_written: u64,
}

#[derive(Default)]
pub struct ExportState {
    active_session: Arc<Mutex<Option<FfmpegSession>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegCapabilities {
    pub available: bool,
    pub ffmpeg_path: Option<String>,
    pub version: Option<String>,
    pub h264_nvenc: bool,
    pub hevc_nvenc: bool,
    pub libx264: bool,
    pub prores_ks: bool,
    pub png_mov: bool,
    pub recommended_mp4_encoder: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportStartRequest {
    pub format: String, // "mp4" | "mov"
    pub mov_codec: Option<String>, // "prores_ks" | "png"
    pub mp4_encoder: Option<String>, // "auto" | "h264_nvenc" | "hevc_nvenc" | "libx264"
    pub output_path: String,
    pub source_video_path: Option<String>,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub vflip: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportStartResult {
    pub encoder_used: String,
    pub output_path: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFinishResult {
    pub output_path: String,
    pub frames_written: u64,
}

fn apply_no_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    #[cfg(not(target_os = "windows"))]
    let _ = cmd;
}

/// Resolves a bundled static `ffmpeg.exe` first, then falls back to `ffmpeg` on system PATH.
pub fn resolve_ffmpeg_executable() -> Option<String> {
    let mut candidates = vec![
        PathBuf::from("src-tauri/binaries/ffmpeg.exe"),
        PathBuf::from("binaries/ffmpeg.exe"),
        PathBuf::from("resources/ffmpeg.exe"),
        PathBuf::from("ffmpeg.exe"),
    ];

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.insert(0, exe_dir.join("ffmpeg.exe"));
            candidates.insert(1, exe_dir.join("binaries").join("ffmpeg.exe"));
            candidates.insert(2, exe_dir.join("resources").join("ffmpeg.exe"));
            candidates.insert(
                3,
                exe_dir
                    .join("binaries")
                    .join("ffmpeg-x86_64-pc-windows-msvc.exe"),
            );
        }
    }

    for candidate in candidates {
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }

    // Fallback to system PATH
    let mut cmd = Command::new("ffmpeg");
    cmd.arg("-version")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    apply_no_window(&mut cmd);

    if let Ok(status) = cmd.status() {
        if status.success() {
            return Some("ffmpeg".to_string());
        }
    }

    None
}

fn probe_encoder_usable(ffmpeg_bin: &str, encoder: &str) -> bool {
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=160x160:d=0.04",
        "-frames:v",
        "1",
        "-c:v",
        encoder,
        "-f",
        "null",
        "-",
    ])
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    apply_no_window(&mut cmd);

    cmd.status().map(|s| s.success()).unwrap_or(false)
}

fn detect_capabilities_sync() -> FfmpegCapabilities {
    let Some(ffmpeg_path) = resolve_ffmpeg_executable() else {
        return FfmpegCapabilities {
            available: false,
            ffmpeg_path: None,
            version: None,
            h264_nvenc: false,
            hevc_nvenc: false,
            libx264: false,
            prores_ks: false,
            png_mov: false,
            recommended_mp4_encoder: "libx264".to_string(),
        };
    };

    // Version string
    let mut ver_cmd = Command::new(&ffmpeg_path);
    ver_cmd
        .args(["-hide_banner", "-version"])
        .stderr(Stdio::null());
    apply_no_window(&mut ver_cmd);
    let version = ver_cmd.output().ok().and_then(|out| {
        String::from_utf8_lossy(&out.stdout)
            .lines()
            .next()
            .map(|l| l.trim().to_string())
    });

    // Listed encoders
    let mut enc_cmd = Command::new(&ffmpeg_path);
    enc_cmd
        .args(["-hide_banner", "-encoders"])
        .stderr(Stdio::null());
    apply_no_window(&mut enc_cmd);
    let encoders_text = enc_cmd
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let has_listed = |name: &str| {
        encoders_text
            .lines()
            .any(|line| line.split_whitespace().nth(1) == Some(name))
    };

    let h264_nvenc = has_listed("h264_nvenc") && probe_encoder_usable(&ffmpeg_path, "h264_nvenc");
    let hevc_nvenc = has_listed("hevc_nvenc") && probe_encoder_usable(&ffmpeg_path, "hevc_nvenc");
    let libx264 = has_listed("libx264");
    let prores_ks = has_listed("prores_ks");
    let png_mov = has_listed("png");

    let recommended_mp4_encoder = if h264_nvenc {
        "h264_nvenc".to_string()
    } else {
        "libx264".to_string()
    };

    FfmpegCapabilities {
        available: true,
        ffmpeg_path: Some(ffmpeg_path),
        version,
        h264_nvenc,
        hevc_nvenc,
        libx264,
        prores_ks,
        png_mov,
        recommended_mp4_encoder,
    }
}

#[tauri::command]
pub async fn probe_ffmpeg_encoders() -> Result<FfmpegCapabilities, String> {
    tauri::async_runtime::spawn_blocking(detect_capabilities_sync)
        .await
        .map_err(|err| format!("FFmpeg probe task failed: {err}"))
}

#[tauri::command]
pub async fn pick_export_path(
    app: AppHandle,
    suggested_name: String,
    extension: String,
    filter_label: String,
) -> Result<Option<String>, String> {
    let ext_clean = extension.trim_start_matches('.').to_lowercase();
    let file_name = if suggested_name.to_lowercase().ends_with(&format!(".{ext_clean}")) {
        suggested_name
    } else {
        format!("{suggested_name}.{ext_clean}")
    };

    let selected = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name(&file_name)
            .add_filter(&filter_label, &[ext_clean.as_str()])
            .blocking_save_file()
    })
    .await
    .map_err(|err| format!("Save dialog failed: {err}"))?;

    match selected {
        Some(file_path) => {
            let path = file_path
                .into_path()
                .map_err(|err| format!("Invalid save path: {err}"))?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn write_export_text_file(path: String, content: String) -> Result<String, String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Failed to create output directory: {err}"))?;
    }
    fs::write(&path, content).map_err(|err| format!("Failed to write file: {err}"))?;
    Ok(path)
}

#[tauri::command]
pub async fn start_ffmpeg_export(
    req: ExportStartRequest,
    state: State<'_, ExportState>,
) -> Result<ExportStartResult, String> {
    if req.width == 0 || req.height == 0 {
        return Err("Export dimensions must be greater than zero.".to_string());
    }
    if req.width % 2 != 0 || req.height % 2 != 0 {
        return Err("Export width and height must be even numbers.".to_string());
    }
    let fps = if req.fps > 0.0 && req.fps.is_finite() {
        req.fps
    } else {
        30.0
    };

    {
        let guard = state
            .active_session
            .lock()
            .map_err(|_| "Export state lock poisoned".to_string())?;
        if guard.is_some() {
            return Err("An export is already in progress. Cancel or wait for it to finish.".to_string());
        }
    }

    let caps = tauri::async_runtime::spawn_blocking(detect_capabilities_sync)
        .await
        .map_err(|err| format!("FFmpeg probe failed: {err}"))?;

    let ffmpeg_bin = caps
        .ffmpeg_path
        .ok_or_else(|| "FFmpeg binary not found. Bundle ffmpeg.exe or add it to PATH.".to_string())?;

    if let Some(parent) = Path::new(&req.output_path).parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Failed to create output directory: {err}"))?;
    }

    let mut args: Vec<String> = vec![
        "-y".to_string(),
        "-hide_banner".to_string(),
        "-loglevel".to_string(),
        "error".to_string(),
        "-f".to_string(),
        "rawvideo".to_string(),
        "-pix_fmt".to_string(),
        "rgba".to_string(),
        "-s".to_string(),
        format!("{}x{}", req.width, req.height),
        "-r".to_string(),
        format!("{fps:.6}"),
        "-i".to_string(),
        "pipe:0".to_string(),
    ];

    let vflip = req.vflip.unwrap_or(false);
    let encoder_used: String;

    match req.format.as_str() {
        "mov" => {
            if vflip {
                args.push("-vf".to_string());
                args.push("vflip".to_string());
            }
            let preferred_codec = req.mov_codec.as_deref().unwrap_or("prores_ks");
            let use_png = preferred_codec == "png" || !caps.prores_ks;

            if use_png {
                encoder_used = "png".to_string();
                args.extend([
                    "-c:v".to_string(),
                    "png".to_string(),
                    "-pix_fmt".to_string(),
                    "rgba".to_string(),
                ]);
            } else {
                encoder_used = "prores_ks".to_string();
                args.extend([
                    "-c:v".to_string(),
                    "prores_ks".to_string(),
                    "-profile:v".to_string(),
                    "4444".to_string(),
                    "-vendor".to_string(),
                    "apl0".to_string(),
                    "-pix_fmt".to_string(),
                    "yuva444p10le".to_string(),
                ]);
            }
        }
        _ => {
            // Burned-in .mp4 with optional original audio muxed at 192k AAC
            let has_audio_src = req
                .source_video_path
                .as_ref()
                .map(|p| Path::new(p).is_file())
                .unwrap_or(false);

            if has_audio_src {
                let src = req.source_video_path.as_ref().unwrap();
                args.extend([
                    "-i".to_string(),
                    src.clone(),
                    "-map".to_string(),
                    "0:v:0".to_string(),
                    "-map".to_string(),
                    "1:a?".to_string(),
                    "-c:a".to_string(),
                    "aac".to_string(),
                    "-b:a".to_string(),
                    "192k".to_string(),
                    "-shortest".to_string(),
                ]);
            }

            if vflip {
                args.push("-vf".to_string());
                args.push("vflip".to_string());
            }

            let requested = req.mp4_encoder.as_deref().unwrap_or("auto");
            let resolved_enc = match requested {
                "h264_nvenc" if caps.h264_nvenc => "h264_nvenc",
                "hevc_nvenc" if caps.hevc_nvenc => "hevc_nvenc",
                "libx264" => "libx264",
                "auto" if caps.h264_nvenc => "h264_nvenc",
                _ => "libx264",
            };
            encoder_used = resolved_enc.to_string();

            match resolved_enc {
                "h264_nvenc" => {
                    args.extend([
                        "-c:v".to_string(),
                        "h264_nvenc".to_string(),
                        "-preset".to_string(),
                        "p5".to_string(),
                        "-cq".to_string(),
                        "19".to_string(),
                        "-pix_fmt".to_string(),
                        "yuv420p".to_string(),
                    ]);
                }
                "hevc_nvenc" => {
                    args.extend([
                        "-c:v".to_string(),
                        "hevc_nvenc".to_string(),
                        "-preset".to_string(),
                        "p5".to_string(),
                        "-cq".to_string(),
                        "21".to_string(),
                        "-tag:v".to_string(),
                        "hvc1".to_string(),
                        "-pix_fmt".to_string(),
                        "yuv420p".to_string(),
                    ]);
                }
                _ => {
                    args.extend([
                        "-c:v".to_string(),
                        "libx264".to_string(),
                        "-preset".to_string(),
                        "medium".to_string(),
                        "-crf".to_string(),
                        "18".to_string(),
                        "-pix_fmt".to_string(),
                        "yuv420p".to_string(),
                    ]);
                }
            }

            args.extend(["-movflags".to_string(), "+faststart".to_string()]);
        }
    }

    args.push(req.output_path.clone());

    let mut cmd = Command::new(&ffmpeg_bin);
    cmd.args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    apply_no_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|err| format!("Failed to spawn FFmpeg ({ffmpeg_bin}): {err}"))?;

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open FFmpeg stdin pipe.".to_string())?;

    let stderr = child.stderr.take();
    let stderr_thread = stderr.map(|mut err_pipe| {
        std::thread::spawn(move || {
            let mut buf = String::new();
            let _ = err_pipe.read_to_string(&mut buf);
            buf
        })
    });

    let expected_frame_bytes = (req.width as usize)
        .checked_mul(req.height as usize)
        .and_then(|px| px.checked_mul(4))
        .ok_or_else(|| "Export frame buffer size overflow.".to_string())?;

    let session = FfmpegSession {
        child,
        stdin: Some(stdin),
        stderr_thread,
        output_path: req.output_path.clone(),
        expected_frame_bytes,
        frames_written: 0,
    };

    let mut guard = state
        .active_session
        .lock()
        .map_err(|_| "Export state lock poisoned".to_string())?;
    *guard = Some(session);

    Ok(ExportStartResult {
        encoder_used,
        output_path: req.output_path,
        width: req.width,
        height: req.height,
        fps,
    })
}

/// Streams a single raw RGBA frame directly into FFmpeg's stdin pipe.
/// Accepts raw binary body via Tauri IPC (zero JSON encoding overhead).
#[tauri::command]
pub fn write_ffmpeg_frame(
    request: Request<'_>,
    state: State<'_, ExportState>,
) -> Result<(), String> {
    let bytes: &[u8] = match request.body() {
        InvokeBody::Raw(data) => data.as_slice(),
        InvokeBody::Json(_) => {
            return Err("Expected raw binary RGBA frame buffer in request body.".to_string());
        }
    };

    let mut guard = state
        .active_session
        .lock()
        .map_err(|_| "Export state lock poisoned".to_string())?;
    let session = guard
        .as_mut()
        .ok_or_else(|| "No active FFmpeg export session.".to_string())?;

    if bytes.len() != session.expected_frame_bytes {
        return Err(format!(
            "Frame byte length mismatch: expected {}, got {}.",
            session.expected_frame_bytes,
            bytes.len()
        ));
    }

    let stdin = session
        .stdin
        .as_mut()
        .ok_or_else(|| "FFmpeg stdin pipe is already closed.".to_string())?;

    stdin
        .write_all(bytes)
        .map_err(|err| format!("Failed writing frame to FFmpeg stdin: {err}"))?;
    session.frames_written += 1;

    Ok(())
}

#[tauri::command]
pub async fn finish_ffmpeg_export(
    state: State<'_, ExportState>,
) -> Result<ExportFinishResult, String> {
    let session = {
        let mut guard = state
            .active_session
            .lock()
            .map_err(|_| "Export state lock poisoned".to_string())?;
        guard
            .take()
            .ok_or_else(|| "No active FFmpeg export session to finish.".to_string())?
    };

    tauri::async_runtime::spawn_blocking(move || {
        let FfmpegSession {
            mut child,
            mut stdin,
            stderr_thread,
            output_path,
            frames_written,
            ..
        } = session;

        // Flush and close stdin so FFmpeg finalizes container headers
        if let Some(mut s) = stdin.take() {
            let _ = s.flush();
            drop(s);
        }

        let status = child
            .wait()
            .map_err(|err| format!("Failed waiting for FFmpeg exit: {err}"))?;

        let stderr_text = stderr_thread
            .and_then(|h| h.join().ok())
            .unwrap_or_default();

        if !status.success() {
            let detail = stderr_text.trim();
            return Err(if detail.is_empty() {
                format!("FFmpeg exited with status {status}.")
            } else {
                format!("FFmpeg error: {detail}")
            });
        }

        Ok(ExportFinishResult {
            output_path,
            frames_written,
        })
    })
    .await
    .map_err(|err| format!("Finish export task failed: {err}"))?
}

#[tauri::command]
pub fn cancel_ffmpeg_export(state: State<'_, ExportState>) -> Result<bool, String> {
    let session = {
        let mut guard = state
            .active_session
            .lock()
            .map_err(|_| "Export state lock poisoned".to_string())?;
        guard.take()
    };

    if let Some(mut s) = session {
        drop(s.stdin.take());
        let _ = s.child.kill();
        let _ = s.child.wait();
        if let Some(h) = s.stderr_thread.take() {
            let _ = h.join();
        }
        // Clean up partial output file on cancel
        let _ = fs::remove_file(&s.output_path);
        return Ok(true);
    }

    Ok(false)
}
