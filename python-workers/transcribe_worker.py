#!/usr/bin/env python3
"""
Ephemeral offline transcription worker for Caption Studio.

CLI:
  python transcribe_worker.py --video <path> --model <small|large-v3-turbo|large-v3> \
    --lang <auto|en|hi|...> --device <auto|cuda|cpu> --out <json_path>

Lifecycle:
  1. Extract 16kHz mono pcm_s16le WAV to a temp file via FFmpeg.
  2. Auto-select CUDA float16 or CPU int8 compute type.
  3. Run faster-whisper with word_timestamps=True and vad_filter=True.
  4. Stream newline-delimited JSON progress events to stdout.
  5. Write final transcript JSON to --out, delete temp WAV, release model, exit 0.
"""

from __future__ import annotations

import argparse
import gc
import json
import os
import re
import shutil
import site
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional


def _register_windows_nvidia_dlls() -> None:
    """Register pip-installed NVIDIA CUDA DLL directories on Windows before importing CTranslate2."""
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


MODEL_SUBDIRS = {
    "small": "whisper/small",
    "large-v3-turbo": "whisper/large-v3-turbo",
    "large-v3": "whisper/large-v3",
}


def emit(payload: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def default_models_dir() -> Path:
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "CaptionStudio" / "models"
    return Path.home() / ".config" / "CaptionStudio" / "models"


def resolve_ffmpeg(explicit: Optional[str]) -> str:
    if explicit and Path(explicit).is_file():
        return explicit
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise FileNotFoundError(
        "FFmpeg executable not found on PATH. Install FFmpeg or pass --ffmpeg <path>."
    )


def resolve_model_path(model_name: str, models_dir: Path) -> str:
    candidate = Path(model_name)
    if candidate.is_dir() and (candidate / "model.bin").is_file():
        return str(candidate)

    subdir = MODEL_SUBDIRS.get(model_name)
    if subdir:
        local_dir = models_dir / subdir
        if local_dir.is_dir() and (local_dir / "model.bin").is_file():
            return str(local_dir)

    raise FileNotFoundError(
        f"Whisper model '{model_name}' not found in {models_dir}. "
        "Download it first from the Models panel in Caption Studio."
    )


def format_device_label(device: str) -> str:
    return "CUDA (GPU)" if device == "cuda" else "CPU (INT8)"


def select_device_and_compute(requested: str) -> tuple[str, str]:
    cuda_available = False
    try:
        import ctranslate2

        cuda_available = ctranslate2.get_cuda_device_count() > 0
    except Exception:
        cuda_available = False

    if requested == "cuda":
        if not cuda_available:
            return "cpu", "int8"
        return "cuda", "float16"
    if requested == "cpu":
        return "cpu", "int8"
    return ("cuda", "float16") if cuda_available else ("cpu", "int8")


def extract_audio_wav(ffmpeg_bin: str, video_path: Path, wav_path: Path) -> None:
    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(video_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        str(wav_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "Unknown FFmpeg error").strip()
        raise RuntimeError(f"FFmpeg audio extraction failed: {err}")


def load_wav_float32(wav_path: Path) -> Any:
    """
    Load a 16kHz mono pcm_s16le WAV directly via stdlib wave + numpy.
    Bypasses PyAV (av.open), avoiding the metadata_errors incompatibility
    with newer PyAV versions (av 14+/19+) and faster-whisper.
    """
    import numpy as np

    with wave.open(str(wav_path), "rb") as wf:
        if wf.getnchannels() != 1 or wf.getsampwidth() != 2:
            raise RuntimeError(
                f"Expected mono 16-bit WAV, got {wf.getnchannels()}ch {wf.getsampwidth() * 8}-bit."
            )
        pcm_bytes = wf.readframes(wf.getnframes())
    return np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0


def should_accent_word(text: str) -> bool:
    clean = re.sub(r"[^\w]", "", text)
    if not clean:
        return False
    if any(ch.isdigit() for ch in clean):
        return True
    if len(clean) >= 3 and clean.isupper():
        return True
    return False


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Ephemeral faster-whisper transcription worker.")
    parser.add_argument("--video", type=Path, required=True, help="Input video or audio file path")
    parser.add_argument(
        "--model",
        type=str,
        default="large-v3-turbo",
        help="Whisper model key (small, large-v3-turbo, large-v3) or local model directory",
    )
    parser.add_argument("--lang", type=str, default="auto", help="Language code or 'auto'")
    parser.add_argument("--device", type=str, default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--models-dir", type=Path, default=default_models_dir())
    parser.add_argument("--ffmpeg", type=str, default=None, help="Optional explicit ffmpeg path")
    parser.add_argument("--out", type=Path, required=True, help="Output transcript JSON file path")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    temp_wav: Optional[Path] = None
    model = None

    try:
        if not args.video.is_file():
            raise FileNotFoundError(f"Input video file not found: {args.video}")

        ffmpeg_bin = resolve_ffmpeg(args.ffmpeg)
        model_path = resolve_model_path(args.model, args.models_dir)
        device, compute_type = select_device_and_compute(args.device)

        emit(
            {
                "stage": "extracting_audio",
                "progress": 5,
                "device": format_device_label(device),
                "computeType": compute_type,
                "message": "Extracting 16kHz mono audio track...",
            }
        )

        fd, temp_wav_str = tempfile.mkstemp(prefix="captionstudio_audio_", suffix=".wav")
        os.close(fd)
        temp_wav = Path(temp_wav_str)

        extract_audio_wav(ffmpeg_bin, args.video, temp_wav)

        emit(
            {
                "stage": "loading_model",
                "progress": 18,
                "device": format_device_label(device),
                "computeType": compute_type,
                "message": f"Loading Whisper ({args.model}) on {format_device_label(device)}...",
            }
        )

        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise RuntimeError(
                "faster-whisper is not installed. Run: pip install -r python-workers/requirements.txt"
            ) from exc

        try:
            model = WhisperModel(model_path, device=device, compute_type=compute_type)
        except RuntimeError as exc:
            err_lower = str(exc).lower()
            is_cuda_dll_error = (
                "cublas" in err_lower
                or "cudnn" in err_lower
                or "cuda" in err_lower
                or "dll" in err_lower
                or "cannot be loaded" in err_lower
            )
            if device == "cuda" and args.device in ("cuda", "auto") and is_cuda_dll_error:
                device, compute_type = "cpu", "int8"
                emit(
                    {
                        "stage": "loading_model",
                        "progress": 18,
                        "device": format_device_label(device),
                        "computeType": compute_type,
                        "message": "CUDA DLLs unavailable, falling back to CPU INT8",
                    }
                )
                model = WhisperModel(model_path, device=device, compute_type=compute_type)
            else:
                raise

        device_badge = format_device_label(device)
        emit(
            {
                "stage": "loading_model",
                "progress": 22,
                "device": device_badge,
                "computeType": compute_type,
                "message": f"Loaded Whisper ({args.model}) on {device_badge}.",
            }
        )

        language_arg = None if args.lang in ("auto", "", "none") else args.lang
        emit(
            {
                "stage": "transcribing",
                "progress": 25,
                "device": device_badge,
                "computeType": compute_type,
                "message": "Transcribing audio with word-level timestamps...",
            }
        )

        audio_array = load_wav_float32(temp_wav)
        segments_iter, info = model.transcribe(
            audio_array,
            language=language_arg,
            word_timestamps=True,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400},
        )

        duration = float(getattr(info, "duration", 0.0) or 0.0)
        detected_lang = str(getattr(info, "language", language_arg or "en"))

        words: List[Dict[str, Any]] = []
        segments_out: List[Dict[str, Any]] = []
        word_counter = 0

        for seg_idx, segment in enumerate(segments_iter):
            seg_word_ids: List[str] = []
            seg_words = list(getattr(segment, "words", None) or [])

            if seg_words:
                for w_idx, w in enumerate(seg_words):
                    token_text = str(getattr(w, "word", "")).strip()
                    if not token_text:
                        continue
                    word_counter += 1
                    wid = f"w-{word_counter}"
                    start_t = round(float(w.start), 3)
                    end_t = round(max(float(w.end), start_t + 0.04), 3)
                    prob = float(getattr(w, "probability", 0.9) or 0.9)
                    is_end_of_seg = w_idx == len(seg_words) - 1
                    is_punct_break = bool(re.search(r"[.!?]$", token_text))

                    words.append(
                        {
                            "id": wid,
                            "word": token_text,
                            "start": start_t,
                            "end": end_t,
                            "confidence": round(max(0.0, min(1.0, prob)), 3),
                            "isAccentKeyword": should_accent_word(token_text),
                            "lineBreakAfter": is_end_of_seg or is_punct_break,
                        }
                    )
                    seg_word_ids.append(wid)
            else:
                fallback_tokens = str(getattr(segment, "text", "")).strip().split()
                if fallback_tokens:
                    seg_start = float(segment.start)
                    seg_end = max(float(segment.end), seg_start + 0.1)
                    span = seg_end - seg_start
                    total_chars = sum(max(1, len(t)) for t in fallback_tokens)
                    cursor = seg_start
                    for t_idx, token_text in enumerate(fallback_tokens):
                        word_counter += 1
                        wid = f"w-{word_counter}"
                        share = (max(1, len(token_text)) / max(1, total_chars)) * span
                        w_start = round(cursor, 3)
                        cursor += share
                        w_end = round(max(cursor, w_start + 0.04), 3)
                        words.append(
                            {
                                "id": wid,
                                "word": token_text,
                                "start": w_start,
                                "end": w_end,
                                "confidence": 0.85,
                                "isAccentKeyword": should_accent_word(token_text),
                                "lineBreakAfter": t_idx == len(fallback_tokens) - 1,
                            }
                        )
                        seg_word_ids.append(wid)

            segments_out.append(
                {
                    "id": f"seg-{seg_idx + 1}",
                    "start": round(float(segment.start), 3),
                    "end": round(float(segment.end), 3),
                    "text": str(getattr(segment, "text", "")).strip(),
                    "wordIds": seg_word_ids,
                }
            )

            if duration > 0:
                ratio = min(1.0, float(segment.end) / duration)
                pct = 25 + int(ratio * 70)
            else:
                pct = min(95, 25 + (seg_idx + 1) * 5)

            emit(
                {
                    "stage": "transcribing",
                    "progress": pct,
                    "wordCount": len(words),
                    "language": detected_lang,
                    "message": f"Transcribed {len(words)} words...",
                }
            )

        payload = {
            "language": detected_lang,
            "model": args.model,
            "device": device,
            "computeType": compute_type,
            "durationSec": round(duration, 3),
            "words": words,
            "segments": segments_out,
        }

        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

        emit(
            {
                "stage": "complete",
                "progress": 100,
                "out": str(args.out),
                "wordCount": len(words),
                "language": detected_lang,
                "device": device_badge,
                "message": f"Transcription complete ({len(words)} words).",
            }
        )
        return 0
    except KeyboardInterrupt:
        emit({"stage": "cancelled", "progress": 0, "message": "Transcription cancelled."})
        return 130
    except Exception as exc:
        emit({"stage": "error", "progress": 0, "error": str(exc)})
        return 1
    finally:
        # Release model references and delete temporary WAV file before exiting
        if model is not None:
            del model
            gc.collect()
        if temp_wav is not None and temp_wav.exists():
            try:
                temp_wav.unlink()
            except OSError:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
