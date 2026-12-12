#!/usr/bin/env python3
"""
Ephemeral offline translation worker for Caption Studio (CTranslate2 + NLLB-200).

CLI:
  python translate_worker.py --transcript <json_path> --src <nllb_code> \
    --tgt <nllb_code> --out <json_path>

Lifecycle:
  1. Load transcript words/segments from --transcript JSON.
  2. Group words into natural phrase segments when segments are absent.
  3. Translate segments offline using ctranslate2.Translator + NLLB-200-distilled-600M.
  4. Proportionally realign word timestamps across each translated phrase by character length.
  5. Preserve source text & segments for Bilingual Dual-Line stacked rendering.
  6. Stream JSON progress events to stdout, write output JSON to --out, release model, exit 0.
"""

from __future__ import annotations

import argparse
import gc
import json
import os
import re
import site
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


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


DEFAULT_NLLB_SUBDIR = "nllb/nllb-200-distilled-600M"


def emit(payload: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def default_models_dir() -> Path:
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "CaptionStudio" / "models"
    return Path.home() / ".config" / "CaptionStudio" / "models"


def resolve_nllb_dir(models_dir: Path, explicit: Optional[Path]) -> Path:
    if explicit and explicit.is_dir() and (explicit / "model.bin").is_file():
        return explicit
    local = models_dir / DEFAULT_NLLB_SUBDIR
    if local.is_dir() and (local / "model.bin").is_file():
        return local
    raise FileNotFoundError(
        f"NLLB-200 model not found in {local}. "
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

    if requested == "cuda" and cuda_available:
        return "cuda", "float16"
    if requested == "cpu":
        return "cpu", "int8"
    return ("cuda", "float16") if cuda_available else ("cpu", "int8")


def group_words_into_segments(words: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Group word tokens into natural phrase/sentence segments."""
    segments: List[Dict[str, Any]] = []
    bucket: List[Dict[str, Any]] = []

    for idx, word in enumerate(words):
        bucket.append(word)
        token_text = str(word.get("word", "")).strip()
        is_sentence_end = bool(re.search(r"[.!?]$", token_text))
        has_break = bool(word.get("lineBreakAfter"))
        next_gap = 0.0
        if idx + 1 < len(words):
            next_gap = float(words[idx + 1].get("start", 0.0)) - float(word.get("end", 0.0))

        if is_sentence_end or has_break or next_gap >= 0.65 or len(bucket) >= 12 or idx == len(words) - 1:
            start = float(bucket[0].get("start", 0.0))
            end = max(float(bucket[-1].get("end", start + 0.2)), start + 0.2)
            text = " ".join(str(w.get("word", "")).strip() for w in bucket).strip()
            if text:
                segments.append(
                    {
                        "id": f"seg-{len(segments) + 1}",
                        "start": round(start, 3),
                        "end": round(end, 3),
                        "text": text,
                        "wordIds": [str(w.get("id", "")) for w in bucket],
                    }
                )
            bucket = []

    return segments


def realign_translated_words(
    translated_text: str,
    start: float,
    end: float,
    id_prefix: str,
) -> List[Dict[str, Any]]:
    """
    Distribute segment [start, end] proportionally across translated tokens
    by character length so highlight/karaoke animations remain synchronized.
    """
    tokens = [tok for tok in translated_text.strip().split() if tok]
    if not tokens:
        return []

    safe_end = max(end, start + 0.12 * len(tokens))
    duration = safe_end - start
    weights = [max(1, len(tok)) for tok in tokens]
    total_weight = sum(weights)

    cursor = start
    aligned: List[Dict[str, Any]] = []
    for idx, (tok, weight) in enumerate(zip(tokens, weights)):
        share = (weight / total_weight) * duration
        w_start = round(cursor, 3)
        cursor += share
        w_end = round(max(cursor, w_start + 0.04), 3)
        aligned.append(
            {
                "id": f"{id_prefix}-t-{idx + 1}",
                "word": tok,
                "start": w_start,
                "end": w_end,
                "confidence": 0.95,
                "isAccentKeyword": False,
                "lineBreakAfter": idx == len(tokens) - 1,
            }
        )
    return aligned


class NllbTokenizerAdapter:
    """Supports either sentencepiece.bpe.model or HuggingFace tokenizer.json."""

    def __init__(self, model_dir: Path) -> None:
        self._mode = ""
        self._sp = None
        self._tok = None

        sp_path = model_dir / "sentencepiece.bpe.model"
        tok_path = model_dir / "tokenizer.json"

        if sp_path.is_file():
            import sentencepiece as spm

            self._sp = spm.SentencePieceProcessor(model_file=str(sp_path))
            self._mode = "sentencepiece"
        elif tok_path.is_file():
            from tokenizers import Tokenizer

            self._tok = Tokenizer.from_file(str(tok_path))
            self._mode = "tokenizers"
        else:
            raise FileNotFoundError(
                f"Neither sentencepiece.bpe.model nor tokenizer.json found in {model_dir}"
            )

    def encode(self, text: str) -> List[str]:
        if self._mode == "sentencepiece" and self._sp is not None:
            return list(self._sp.encode(text, out_type=str))
        if self._mode == "tokenizers" and self._tok is not None:
            return list(self._tok.encode(text).tokens)
        return []

    def decode(self, tokens: List[str]) -> str:
        filtered = [t for t in tokens if t not in ("</s>", "<s>", "<pad>")]
        if self._mode == "sentencepiece" and self._sp is not None:
            return str(self._sp.decode(filtered)).strip()
        if self._mode == "tokenizers" and self._tok is not None:
            ids = [tid for tid in (self._tok.token_to_id(t) for t in filtered) if tid is not None]
            return str(self._tok.decode(ids)).strip()
        return " ".join(filtered).strip()


def translate_segments(
    translator: Any,
    tokenizer: NllbTokenizerAdapter,
    segments: List[Dict[str, Any]],
    src_lang: str,
    tgt_lang: str,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    translated_segments: List[Dict[str, Any]] = []
    translated_words: List[Dict[str, Any]] = []

    total = max(len(segments), 1)
    for idx, seg in enumerate(segments):
        source_text = str(seg.get("text", "")).strip()
        start = float(seg.get("start", 0.0))
        end = float(seg.get("end", start + 0.5))
        seg_id = str(seg.get("id", f"seg-{idx + 1}"))

        if not source_text:
            continue

        source_tokens = [src_lang] + tokenizer.encode(source_text) + ["</s>"]
        results = translator.translate_batch(
            [source_tokens],
            target_prefix=[[tgt_lang]],
            beam_size=2,
            max_decoding_length=256,
        )

        hyp_tokens = list(results[0].hypotheses[0])
        if hyp_tokens and hyp_tokens[0] == tgt_lang:
            hyp_tokens = hyp_tokens[1:]
        translated_text = tokenizer.decode(hyp_tokens)

        seg_translated_words = realign_translated_words(translated_text, start, end, seg_id)
        translated_words.extend(seg_translated_words)

        translated_segments.append(
            {
                "id": seg_id,
                "start": round(start, 3),
                "end": round(end, 3),
                "text": source_text,
                "translatedText": translated_text,
                "wordIds": list(seg.get("wordIds", [])),
                "translatedWordIds": [w["id"] for w in seg_translated_words],
            }
        )

        pct = 20 + int(((idx + 1) / total) * 76)
        emit(
            {
                "stage": "translating",
                "progress": pct,
                "segmentIndex": idx + 1,
                "segmentCount": total,
                "message": f"Translated phrase {idx + 1}/{total}...",
            }
        )

    return translated_segments, translated_words


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Ephemeral NLLB-200 CTranslate2 translation worker.")
    parser.add_argument("--transcript", type=Path, required=True, help="Input transcript JSON path")
    parser.add_argument("--src", type=str, required=True, help="Source NLLB language code (e.g. eng_Latn)")
    parser.add_argument("--tgt", type=str, required=True, help="Target NLLB language code (e.g. hin_Deva)")
    parser.add_argument("--device", type=str, default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--models-dir", type=Path, default=default_models_dir())
    parser.add_argument("--model-path", type=Path, default=None, help="Optional explicit NLLB model directory")
    parser.add_argument("--bilingual", action="store_true", help="Include bilingual dual-line metadata")
    parser.add_argument("--out", type=Path, required=True, help="Output translated transcript JSON path")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    translator = None
    tokenizer = None

    try:
        if not args.transcript.is_file():
            raise FileNotFoundError(f"Transcript file not found: {args.transcript}")

        raw_data = json.loads(args.transcript.read_text(encoding="utf-8"))
        words: List[Dict[str, Any]] = list(raw_data.get("words", []))
        segments: List[Dict[str, Any]] = list(raw_data.get("segments", []))

        if not segments and words:
            segments = group_words_into_segments(words)

        if not segments:
            raise ValueError("Input transcript contains no words or segments to translate.")

        model_dir = resolve_nllb_dir(args.models_dir, args.model_path)
        device, compute_type = select_device_and_compute(args.device)

        emit(
            {
                "stage": "loading_model",
                "progress": 10,
                "device": format_device_label(device),
                "computeType": compute_type,
                "message": f"Loading NLLB-200 on {format_device_label(device)}...",
            }
        )

        try:
            import ctranslate2
        except ImportError as exc:
            raise RuntimeError(
                "ctranslate2 is not installed. Run: pip install -r python-workers/requirements.txt"
            ) from exc

        tokenizer = NllbTokenizerAdapter(model_dir)
        try:
            translator = ctranslate2.Translator(str(model_dir), device=device, compute_type=compute_type)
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
                        "progress": 10,
                        "device": format_device_label(device),
                        "computeType": compute_type,
                        "message": "CUDA DLLs unavailable, falling back to CPU INT8",
                    }
                )
                translator = ctranslate2.Translator(str(model_dir), device=device, compute_type=compute_type)
            else:
                raise

        device_badge = format_device_label(device)
        emit(
            {
                "stage": "loading_model",
                "progress": 16,
                "device": device_badge,
                "computeType": compute_type,
                "message": f"Loaded NLLB-200 on {device_badge}.",
            }
        )

        emit(
            {
                "stage": "translating",
                "progress": 20,
                "device": device_badge,
                "message": f"Translating {len(segments)} phrases ({args.src} -> {args.tgt})...",
            }
        )

        translated_segments, translated_words = translate_segments(
            translator,
            tokenizer,
            segments,
            args.src,
            args.tgt,
        )

        output_payload = {
            "sourceLanguage": args.src,
            "targetLanguage": args.tgt,
            "bilingual": bool(args.bilingual),
            "device": device,
            "computeType": compute_type,
            "words": words,
            "translatedWords": translated_words,
            "segments": translated_segments,
        }

        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(output_payload, ensure_ascii=False, indent=2), encoding="utf-8")

        emit(
            {
                "stage": "complete",
                "progress": 100,
                "out": str(args.out),
                "segmentCount": len(translated_segments),
                "translatedWordCount": len(translated_words),
                "device": device_badge,
                "message": f"Translation complete ({len(translated_segments)} phrases).",
            }
        )
        return 0
    except KeyboardInterrupt:
        emit({"stage": "cancelled", "progress": 0, "message": "Translation cancelled."})
        return 130
    except Exception as exc:
        emit({"stage": "error", "progress": 0, "error": str(exc)})
        return 1
    finally:
        if translator is not None:
            del translator
        if tokenizer is not None:
            del tokenizer
        gc.collect()


if __name__ == "__main__":
    raise SystemExit(main())
