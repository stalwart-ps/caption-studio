#!/usr/bin/env python3
"""
Resumable offline HuggingFace model downloader & verifier for Caption Studio.

Streams newline-delimited JSON progress events to stdout and exits immediately
upon completion so zero background memory is retained.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List


MODEL_REGISTRY: Dict[str, Dict[str, Any]] = {
    "whisper-small": {
        "family": "whisper",
        "subdir": "whisper/small",
        "repo_id": "Systran/faster-whisper-small",
        "display_name": "Whisper Small",
        "size_mb": 465,
        "required_files": ["model.bin", "config.json", "tokenizer.json"],
    },
    "whisper-large-v3-turbo": {
        "family": "whisper",
        "subdir": "whisper/large-v3-turbo",
        "repo_id": "mobiuslabsgmbh/faster-whisper-large-v3-turbo",
        "display_name": "Whisper Large-v3-Turbo",
        "size_mb": 1540,
        "required_files": ["model.bin", "config.json", "tokenizer.json"],
    },
    "whisper-large-v3": {
        "family": "whisper",
        "subdir": "whisper/large-v3",
        "repo_id": "Systran/faster-whisper-large-v3",
        "display_name": "Whisper Large-v3",
        "size_mb": 2950,
        "required_files": ["model.bin", "config.json", "tokenizer.json"],
    },
    "nllb-200-distilled-600m": {
        "family": "nllb",
        "subdir": "nllb/nllb-200-distilled-600M",
        "repo_id": "JustFrederik/nllb-200-distilled-600M-ct2-int8",
        "display_name": "NLLB-200 Distilled 600M (INT8)",
        "size_mb": 620,
        "required_files": ["model.bin", "config.json", "shared_vocabulary.txt", "sentencepiece.bpe.model"],
        "alt_required_any": [
            ["shared_vocabulary.txt", "shared_vocabulary.json", "source_vocabulary.txt"],
            ["sentencepiece.bpe.model", "tokenizer.json"],
        ],
    },
    "modnet-segmentation": {
        "family": "segmentation",
        "subdir": "segmentation",
        "repo_id": "TheEeeeLin/HivisionIDPhotos_matting",
        "display_name": "MODNet Portrait Matting",
        "size_mb": 25,
        "required_files": ["modnet_photographic_portrait_matting.onnx"],
        "files": ["modnet_photographic_portrait_matting.onnx"],
    },
}


def emit(payload: Dict[str, Any]) -> None:
    """Emit a single flushed JSON line to stdout."""
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def default_models_dir() -> Path:
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "CaptionStudio" / "models"
    return Path.home() / ".config" / "CaptionStudio" / "models"


def compute_dir_size_bytes(directory: Path) -> int:
    if not directory.exists():
        return 0
    total = 0
    for item in directory.rglob("*"):
        if item.is_file():
            try:
                total += item.stat().st_size
            except OSError:
                pass
    return total


def is_model_ready(model_dir: Path, spec: Dict[str, Any]) -> bool:
    if not model_dir.exists():
        return False
    alt_groups: List[List[str]] | None = spec.get("alt_required_any")
    if alt_groups:
        if not (model_dir / "model.bin").is_file() or not (model_dir / "config.json").is_file():
            return False
        for group in alt_groups:
            if not any((model_dir / candidate).is_file() for candidate in group):
                return False
        return True
    for rel in spec["required_files"]:
        if not (model_dir / rel).is_file():
            return False
    return True


def verify_models(models_dir: Path) -> List[Dict[str, Any]]:
    statuses: List[Dict[str, Any]] = []
    for model_id, spec in MODEL_REGISTRY.items():
        target = models_dir / spec["subdir"]
        ready = is_model_ready(target, spec)
        disk_bytes = compute_dir_size_bytes(target)
        statuses.append(
            {
                "id": model_id,
                "family": spec["family"],
                "displayName": spec["display_name"],
                "repoId": spec["repo_id"],
                "path": str(target),
                "expectedSizeMb": spec["size_mb"],
                "diskSizeBytes": disk_bytes,
                "installed": ready,
            }
        )
    return statuses


def download_model(model_id: str, models_dir: Path) -> int:
    spec = MODEL_REGISTRY.get(model_id)
    if not spec:
        emit({"stage": "error", "progress": 0, "error": f"Unknown model id: {model_id}"})
        return 1

    target_dir = models_dir / spec["subdir"]
    target_dir.mkdir(parents=True, exist_ok=True)

    emit(
        {
            "stage": "starting",
            "modelId": model_id,
            "progress": 2,
            "message": f"Preparing download for {spec['display_name']}...",
        }
    )

    try:
        from huggingface_hub import HfApi, hf_hub_download
    except ImportError as exc:
        emit(
            {
                "stage": "error",
                "modelId": model_id,
                "progress": 0,
                "error": (
                    "huggingface-hub is not installed. Run: "
                    "pip install -r python-workers/requirements.txt"
                ),
            }
        )
        return 1

    try:
        api = HfApi()
        repo_id = spec["repo_id"]
        explicit_files: List[str] | None = spec.get("files")
        if explicit_files:
            repo_files = list(explicit_files)
        else:
            repo_files = [
                f
                for f in api.list_repo_files(repo_id=repo_id)
                if not f.startswith(".") and not f.endswith(".md")
            ]
        if not repo_files:
            raise RuntimeError(f"No downloadable files found in {repo_id}")

        total = len(repo_files)
        for idx, filename in enumerate(repo_files):
            pct = 5 + int((idx / max(total, 1)) * 88)
            emit(
                {
                    "stage": "downloading",
                    "modelId": model_id,
                    "file": filename,
                    "fileIndex": idx + 1,
                    "fileCount": total,
                    "progress": pct,
                    "message": f"Downloading {filename} ({idx + 1}/{total})...",
                }
            )
            hf_hub_download(
                repo_id=repo_id,
                filename=filename,
                local_dir=str(target_dir),
                resume_download=True,
            )

        # Ensure sentencepiece model is also present for NLLB if missing in CT2 repo
        if spec["family"] == "nllb":
            sp_path = target_dir / "sentencepiece.bpe.model"
            if not sp_path.is_file() and not (target_dir / "tokenizer.json").is_file():
                emit(
                    {
                        "stage": "downloading",
                        "modelId": model_id,
                        "file": "sentencepiece.bpe.model",
                        "progress": 94,
                        "message": "Fetching NLLB sentencepiece tokenizer...",
                    }
                )
                hf_hub_download(
                    repo_id="facebook/nllb-200-distilled-600M",
                    filename="sentencepiece.bpe.model",
                    local_dir=str(target_dir),
                    resume_download=True,
                )

        if not is_model_ready(target_dir, spec):
            raise RuntimeError("Download completed but required model files are missing.")

        size_bytes = compute_dir_size_bytes(target_dir)
        emit(
            {
                "stage": "complete",
                "modelId": model_id,
                "progress": 100,
                "path": str(target_dir),
                "diskSizeBytes": size_bytes,
                "message": f"{spec['display_name']} is ready offline.",
            }
        )
        return 0
    except KeyboardInterrupt:
        emit({"stage": "cancelled", "modelId": model_id, "progress": 0, "message": "Download cancelled."})
        return 130
    except Exception as exc:
        emit({"stage": "error", "modelId": model_id, "progress": 0, "error": str(exc)})
        return 1


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download and verify offline AI models for Caption Studio.")
    parser.add_argument("--models-dir", type=Path, default=default_models_dir(), help="Root models directory")
    parser.add_argument("--model", type=str, choices=sorted(MODEL_REGISTRY.keys()), help="Model ID to download")
    parser.add_argument("--verify", action="store_true", help="Verify installed models and output JSON status")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    args.models_dir.mkdir(parents=True, exist_ok=True)

    if args.verify or not args.model:
        statuses = verify_models(args.models_dir)
        emit({"stage": "verify", "progress": 100, "modelsDir": str(args.models_dir), "models": statuses})
        return 0

    return download_model(args.model, args.models_dir)


if __name__ == "__main__":
    raise SystemExit(main())
