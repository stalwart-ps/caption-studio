#!/usr/bin/env python3
"""
Ephemeral offline foreground speaker segmentation worker for Caption Studio.

Uses onnxruntime + MODNet (~25 MB) to generate a cached compressed grayscale
alpha matte video for `compositing.behindSubject === true` presets.

CLI:
  python segment_worker.py --video <path> [--model <onnx_path>] \
    [--models-dir <dir>] [--cache-dir <dir>] [--device <auto|cuda|cpu>] \
    [--ffmpeg <path>] [--out <json_path>] [--force]

Lifecycle:
  1. Compute deterministic cache key from video path, size, and mtime.
  2. Return immediately if a valid cached matte video already exists.
  3. Load MODNet ONNX model with CUDAExecutionProvider (if available) or CPU.
  4. Stream video frames through MODNet and pipe grayscale alpha matte frames
     into FFmpeg stdin to produce a lightweight H.264 matte video.
  5. Atomically move matte to cache, write result JSON to --out, release ONNX
     session & memory, and exit 0 immediately (Zero Zombie RAM/VRAM).
"""

from __future__ import annotations

import argparse
import gc
import hashlib
import json
import os
import shutil
import site
import subprocess
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


def _register_windows_nvidia_dlls() -> None:
    """Register pip-installed NVIDIA CUDA DLL directories on Windows before importing onnxruntime."""
    if sys.platform != "win32":
        return

    candidate_roots: List[Path] = [Path(sys.prefix) / "Lib" / "site-packages"]
    if hasattr(sys, "base_prefix") and sys.base_prefix != sys.prefix:
        candidate_roots.append(Path(sys.base_prefix) / "Lib" / "site-packages")
    try:
        for sp in site.getsitepackages():
            candidate_roots.append(Path(sp))
    except Exception:
        pass
    try:
        user_sp = site.getusersitepackages()
        if user_sp:
            candidate_roots.append(Path(user_sp))
    except Exception:
        pass

    seen: set[str] = set()
    dll_subdirs = (
        Path("nvidia") / "cublas" / "bin",
        Path("nvidia") / "cudnn" / "bin",
    )
    existing_path = os.environ.get("PATH", "")
    path_parts = [p for p in existing_path.split(os.pathsep) if p]
    prepend_dirs: List[str] = []

    for root in candidate_roots:
        for rel in dll_subdirs:
            dll_dir = root / rel
            if not dll_dir.is_dir():
                continue
            resolved = str(dll_dir.resolve())
            if resolved in seen:
                continue
            seen.add(resolved)
            try:
                os.add_dll_directory(resolved)
            except OSError:
                pass
            if resolved not in path_parts:
                prepend_dirs.append(resolved)

    if prepend_dirs:
        os.environ["PATH"] = os.pathsep.join(prepend_dirs + path_parts)


_register_windows_nvidia_dlls()


MODEL_FILENAME = "modnet_photographic_portrait_matting.onnx"
MODEL_SUBPATH = Path("segmentation") / MODEL_FILENAME
REF_SIZE = 512


def emit(payload: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def default_models_dir() -> Path:
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "CaptionStudio" / "models"
    return Path.home() / ".config" / "CaptionStudio" / "models"


def default_cache_dir() -> Path:
    return Path(tempfile.gettempdir()) / "captionstudio_mattes"


def resolve_ffmpeg(explicit: Optional[str]) -> str:
    if explicit and Path(explicit).is_file():
        return explicit
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise FileNotFoundError(
        "FFmpeg executable not found on PATH. Install FFmpeg or pass --ffmpeg <path>."
    )


def resolve_model_path(explicit: Optional[str], models_dir: Path) -> Path:
    if explicit:
        p = Path(explicit)
        if p.is_file():
            return p
        if p.is_dir() and (p / MODEL_FILENAME).is_file():
            return p / MODEL_FILENAME

    local = models_dir / MODEL_SUBPATH
    if local.is_file():
        return local

    raise FileNotFoundError(
        f"MODNet ONNX model not found at {local}. "
        "Place modnet_photographic_portrait_matting.onnx (~25 MB) in "
        f"{local.parent} or download it from the Models panel."
    )


def compute_cache_key(video_path: Path) -> str:
    stat = video_path.stat()
    raw = f"{video_path.resolve()}|{stat.st_size}|{stat.st_mtime_ns}|modnet_v1"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def format_device_label(is_cuda: bool) -> str:
    return "CUDA (GPU)" if is_cuda else "CPU (INT8)"


def select_providers(ort: Any, requested: str) -> Tuple[List[str], str]:
    available = set(ort.get_available_providers())
    if requested in ("auto", "cuda") and "CUDAExecutionProvider" in available:
        return ["CUDAExecutionProvider", "CPUExecutionProvider"], "cuda"
    return ["CPUExecutionProvider"], "cpu"


def _static_int_dim(value: Any) -> Optional[int]:
    if isinstance(value, int) and value > 0:
        return value
    return None


def resolve_input_layout(
    input_shape: Any, enc_w: int, enc_h: int, ref_size: int = REF_SIZE
) -> Tuple[int, int, bool]:
    """
    Determine (target_w, target_h, is_nchw) from an ONNX input tensor shape.
    Supports both NCHW ([B, 3, H, W]) and NHWC ([B, H, W, 3]) models, with either
    fixed dimensions (e.g. 512x512 in HivisionIDPhotos_matting) or dynamic dims.
    """
    shape = list(input_shape) if input_shape is not None else []
    is_nchw = True
    fixed_h: Optional[int] = None
    fixed_w: Optional[int] = None

    if len(shape) == 4:
        c_first = _static_int_dim(shape[1])
        c_last = _static_int_dim(shape[3])
        if c_last == 3 and c_first != 3:
            is_nchw = False
            fixed_h = _static_int_dim(shape[1])
            fixed_w = _static_int_dim(shape[2])
        else:
            is_nchw = True
            fixed_h = _static_int_dim(shape[2])
            fixed_w = _static_int_dim(shape[3])

    if fixed_w is not None and fixed_h is not None:
        return fixed_w, fixed_h, is_nchw

    dyn_w, dyn_h = compute_modnet_dims(enc_w, enc_h, ref_size)
    return (fixed_w or dyn_w), (fixed_h or dyn_h), is_nchw


def extract_alpha_2d(np: Any, matte_out: Any) -> Any:
    """Normalize matting model output tensor to a 2D [H, W] float array."""
    arr = np.asarray(matte_out)
    if arr.ndim == 4:
        if arr.shape[1] == 1:
            return arr[0, 0]
        if arr.shape[-1] == 1:
            return arr[0, :, :, 0]
        return arr[0, 0]
    if arr.ndim == 3:
        if arr.shape[0] == 1:
            return arr[0]
        if arr.shape[-1] == 1:
            return arr[:, :, 0]
        return arr[0]
    if arr.ndim == 2:
        return arr
    return np.squeeze(arr)


def compute_modnet_dims(width: int, height: int, ref_size: int = REF_SIZE) -> Tuple[int, int]:
    """Compute resize dimensions divisible by 32 keeping aspect ratio."""
    if max(height, width) < ref_size or min(height, width) > ref_size:
        if width >= height:
            rw = ref_size
            rh = int(height / width * ref_size)
        else:
            rh = ref_size
            rw = int(width / height * ref_size)
    else:
        rw, rh = width, height

    rw = max(32, rw - (rw % 32))
    rh = max(32, rh - (rh % 32))
    return rw, rh


def preprocess_frame(
    cv2: Any, np: Any, frame_bgr: Any, target_w: int, target_h: int, is_nchw: bool = True
) -> Any:
    rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
    resized = cv2.resize(rgb, (target_w, target_h), interpolation=cv2.INTER_AREA)
    normalized = (resized.astype(np.float32) - 127.5) / 127.5
    if is_nchw:
        return np.transpose(normalized, (2, 0, 1))[np.newaxis, ...]
    return normalized[np.newaxis, ...]


def write_output_json(out_path: Optional[Path], payload: Dict[str, Any]) -> None:
    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def run_segmentation(args: argparse.Namespace) -> int:
    video_path = Path(args.video)
    if not video_path.is_file():
        emit({"stage": "error", "progress": 0, "error": f"Video file not found: {video_path}"})
        return 1

    cache_dir = Path(args.cache_dir) if args.cache_dir else default_cache_dir()
    cache_dir.mkdir(parents=True, exist_ok=True)
    out_path = Path(args.out) if args.out else None

    cache_key = compute_cache_key(video_path)
    matte_path = cache_dir / f"matte_{cache_key}.mp4"
    tmp_matte_path = cache_dir / f"matte_{cache_key}.{os.getpid()}.tmp.mp4"

    # Fast cache hit: return immediately without loading ONNX Runtime
    if not args.force and matte_path.is_file() and matte_path.stat().st_size > 0:
        result = {
            "mattePath": str(matte_path.resolve()),
            "cacheKey": cache_key,
            "cached": True,
            "device": "cache",
        }
        write_output_json(out_path, result)
        emit(
            {
                "stage": "complete",
                "progress": 100,
                "message": "Loaded cached speaker alpha matte.",
                **result,
            }
        )
        return 0

    models_dir = Path(args.models_dir) if args.models_dir else default_models_dir()

    try:
        model_path = resolve_model_path(args.model, models_dir)
        ffmpeg_bin = resolve_ffmpeg(args.ffmpeg)
    except FileNotFoundError as exc:
        emit({"stage": "error", "progress": 0, "error": str(exc)})
        return 1

    emit({"stage": "loading", "progress": 4, "message": "Loading MODNet ONNX model..."})

    try:
        import cv2  # type: ignore
        import numpy as np  # type: ignore
        import onnxruntime as ort  # type: ignore
    except ImportError as exc:
        emit(
            {
                "stage": "error",
                "progress": 0,
                "error": (
                    f"Missing segmentation dependency ({exc}). "
                    "Install onnxruntime-gpu, numpy, and opencv-python-headless."
                ),
            }
        )
        return 1

    cap = None
    ffmpeg_proc = None
    session = None

    try:
        providers, _ = select_providers(ort, args.device)
        sess_options = ort.SessionOptions()
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        if "CUDAExecutionProvider" in providers:
            try:
                session = ort.InferenceSession(
                    str(model_path),
                    sess_options=sess_options,
                    providers=["CUDAExecutionProvider", "CPUExecutionProvider"],
                )
            except Exception as cuda_exc:
                sys.stderr.write(
                    f"[segment_worker] CUDA initialization failed, falling back to CPU: {cuda_exc}\n"
                )
                sys.stderr.flush()
                session = ort.InferenceSession(
                    str(model_path),
                    sess_options=sess_options,
                    providers=["CPUExecutionProvider"],
                )
        else:
            session = ort.InferenceSession(
                str(model_path),
                sess_options=sess_options,
                providers=["CPUExecutionProvider"],
            )

        active_providers = session.get_providers()
        is_cuda_active = "CUDAExecutionProvider" in active_providers
        device_badge = format_device_label(is_cuda_active)

        input_meta = session.get_inputs()[0]
        output_meta = session.get_outputs()[0]
        input_name = input_meta.name
        input_shape = input_meta.shape
        output_name = output_meta.name

        emit(
            {
                "stage": "loading",
                "progress": 6,
                "device": device_badge,
                "message": f"Loaded matting model on {device_badge} (input: {input_name} {input_shape}).",
            }
        )

        cap = cv2.VideoCapture(str(video_path))
        if not cap.isOpened():
            raise RuntimeError(f"Failed to open video stream: {video_path}")

        src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

        if src_w <= 0 or src_h <= 0:
            raise RuntimeError("Invalid video dimensions reported by decoder.")

        # Ensure even dimensions for H.264 yuv420p matte encoding
        enc_w = src_w - (src_w % 2)
        enc_h = src_h - (src_h % 2)
        net_w, net_h, is_nchw = resolve_input_layout(input_shape, enc_w, enc_h, REF_SIZE)

        ffmpeg_cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-vcodec",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "-s",
            f"{enc_w}x{enc_h}",
            "-r",
            f"{fps:.6f}",
            "-i",
            "-",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(tmp_matte_path),
        ]

        ffmpeg_proc = subprocess.Popen(
            ffmpeg_cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )

        emit(
            {
                "stage": "segmenting",
                "progress": 8,
                "device": device_badge,
                "message": f"Generating foreground matte ({device_badge}, {enc_w}x{enc_h})...",
            }
        )

        frame_idx = 0
        last_pct = 8
        assert ffmpeg_proc.stdin is not None

        while True:
            ok, frame_bgr = cap.read()
            if not ok or frame_bgr is None:
                break

            inp = preprocess_frame(cv2, np, frame_bgr, net_w, net_h, is_nchw=is_nchw)
            matte_out = session.run([output_name], {input_name: inp})[0]
            alpha = extract_alpha_2d(np, matte_out)
            alpha = np.clip(alpha, 0.0, 1.0)
            alpha_u8 = (alpha * 255.0).astype(np.uint8)

            if alpha_u8.shape[1] != enc_w or alpha_u8.shape[0] != enc_h:
                alpha_u8 = cv2.resize(alpha_u8, (enc_w, enc_h), interpolation=cv2.INTER_LINEAR)

            ffmpeg_proc.stdin.write(alpha_u8.tobytes())
            frame_idx += 1

            if total_frames > 0:
                pct = 8 + int((frame_idx / total_frames) * 88)
                if pct >= last_pct + 2 or frame_idx == total_frames:
                    last_pct = pct
                    emit(
                        {
                            "stage": "segmenting",
                            "progress": min(96, pct),
                            "message": f"Segmenting frame {frame_idx}/{total_frames}",
                        }
                    )
            elif frame_idx % 15 == 0:
                emit(
                    {
                        "stage": "segmenting",
                        "progress": 50,
                        "message": f"Segmenting frame {frame_idx}...",
                    }
                )

        ffmpeg_proc.stdin.close()
        stderr_bytes = ffmpeg_proc.stderr.read() if ffmpeg_proc.stderr else b""
        rc = ffmpeg_proc.wait()
        ffmpeg_proc = None

        if rc != 0:
            err_msg = stderr_bytes.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"FFmpeg matte encoding failed (exit {rc}): {err_msg}")

        if frame_idx == 0 or not tmp_matte_path.is_file() or tmp_matte_path.stat().st_size == 0:
            raise RuntimeError("No frames were segmented from the input video.")

        os.replace(tmp_matte_path, matte_path)

        result = {
            "mattePath": str(matte_path.resolve()),
            "cacheKey": cache_key,
            "width": enc_w,
            "height": enc_h,
            "fps": round(fps, 3),
            "frameCount": frame_idx,
            "device": device_badge,
            "cached": False,
        }
        write_output_json(out_path, result)

        emit(
            {
                "stage": "complete",
                "progress": 100,
                "message": f"Cached speaker matte ({frame_idx} frames).",
                **result,
            }
        )
        return 0
    except Exception as exc:
        if tmp_matte_path.is_file():
            try:
                tmp_matte_path.unlink()
            except OSError:
                pass
        traceback.print_exc(file=sys.stderr)
        sys.stderr.flush()
        emit({"stage": "error", "progress": 0, "error": str(exc)})
        return 1
    finally:
        if cap is not None:
            cap.release()
        if ffmpeg_proc is not None:
            try:
                if ffmpeg_proc.stdin and not ffmpeg_proc.stdin.closed:
                    ffmpeg_proc.stdin.close()
                ffmpeg_proc.terminate()
                ffmpeg_proc.wait(timeout=3)
            except Exception:
                pass
        # Explicit teardown before exit to ensure zero zombie RAM/VRAM
        session = None
        gc.collect()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Ephemeral MODNet ONNX foreground speaker matte generator."
    )
    parser.add_argument("--video", required=True, help="Path to source video file.")
    parser.add_argument("--model", default=None, help="Optional explicit path to MODNet .onnx file.")
    parser.add_argument(
        "--models-dir",
        default=None,
        help="Root models directory (defaults to %%APPDATA%%/CaptionStudio/models).",
    )
    parser.add_argument(
        "--cache-dir",
        default=None,
        help="Directory for cached compressed matte videos.",
    )
    parser.add_argument(
        "--device",
        choices=("auto", "cuda", "cpu"),
        default="auto",
        help="ONNX Runtime execution provider preference.",
    )
    parser.add_argument("--ffmpeg", default=None, help="Optional explicit path to ffmpeg binary.")
    parser.add_argument("--out", default=None, help="Optional JSON output metadata file path.")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenerate matte even if a cached copy already exists.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    sys.exit(run_segmentation(parse_args()))
