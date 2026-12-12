# `tasks.md` — Phased Build Checklist for Antigravity

> **Agent Instructions:** Execute **one phase at a time** in strict sequential order. Before writing code, read `@spec.md` and `@design-system.md`. Mark tasks `[x]` as you complete them, verify every phase's **Verification Gate**, and never leave background AI processes or infinite idle render loops running.

---

## Phase 1: Tauri v2 Shell & Anti-Slop NLE Workspace

* [x] **1.1 Project Scaffolding:** Initialize Tauri v2 (Rust) + React 18 + TypeScript + Vite + Tailwind CSS + Zustand workspace structure per `@spec.md` Section 3.
* [x] **1.2 Design System Tokens:** Configure `tailwind.config.ts` and `index.css` with exact Obsidian palette tokens (`#0B0C0E`, `#121418`, `#1A1D24`, `#F59E0B`), `1px` hairline borders, `Inter` UI font, and `JetBrains Mono` with `font-variant-numeric: tabular-nums` per `@design-system.md`.
* [x] **1.3 Core Studio Controls:** Build reusable `ScrubInput` (horizontal drag `ew-resize`, `Shift` `0.1x` fine precision, `Alt+Click` reset, double-click exact text entry), `InspectorRow` (`42% / 58%` grid, `26px` height), and `PresetCard` components.
* [x] **1.4 3-Pane NLE Shell:** Assemble `TopBar` (`40px`), `LeftPresetDock` (`260px`), `CenterViewport` + `BottomTimeline`, and `RightInspector` (`280px` with `Style`, `3D & Motion`, `Transcript`, `Translate` tabs).
* [x] **1.5 Zero-Copy Video Stage:** Implement native file picker in Rust and stream local `.mp4`/`.mov`/`.mkv` files via Tauri `convertFileSrc()` into `<video>` with aspect ratio switcher (`9:16`, `16:9`, `1:1`), transport controls (`Space` play/pause, arrow frame-step), and toggleable TikTok/Reels/Shorts Safe-Zone guides.
* [x] **1.6 Timeline & Virtualized Transcript:** Load a realistic mock word-timestamp transcript into `useTranscriptStore.ts`; render interactive word blocks on `BottomTimeline` and a virtualized word editor in the `Transcript` tab supporting click-to-seek, inline text edit, Split Line (`Enter`), and Merge Next (`Backspace`).
* [ ] **Phase 1 Verification Gate:** Confirm clean `cargo tauri dev` launch, `< 100 MB` idle RAM footprint, and zero React re-render lag during playback.

---

## Phase 2: Three.js + Troika 3D/2D Caption Engine & Preset System

* [x] **2.1 Lazy WebGL Scene (`CaptionScene.ts`):** Mount transparent Three.js WebGL canvas over `<video>` using normalized `1080p` reference coordinates. Halt `requestAnimationFrame` completely when video playback is paused; render only on playback ticks, scrubs, resizes, or style mutations.
* [x] **2.2 Dual Text Mesh Builder (`TextMeshBuilder.ts`):**
* Integrate `troika-three-text` (Web Worker SDF parsing) for crisp 2D/3D text, vector strokes, and cylindrical curve arcs (`curveArcDeg`).
* Integrate `opentype.js` + `THREE.ExtrudeGeometry` with an LRU glyph cache (`max 256 glyphs`) for true beveled 3D extruded text (`extrusion3D.enabled`).


* [x] **2.3 Custom Surface Shaders (`Shaders.ts`):** Implement multi-stop linear/metallic chrome gradients, animated diagonal specular gloss sweeps, dual-pass Gaussian outer glows, neon voltage flicker, RGB chromatic glitch offsets, and `difference` blend mode.
* [x] **2.4 Layout & Multilingual Engine (`LayoutEngine.ts`):** Implement `single-word`, `phrase-flow`, `stacked-trio`, `pyramid`, and `side-justified` grouping, `accentKeyword` cursive script font swaps (`offsetY`, `rotateDeg`), and automatic `Noto` script fallback + RTL layout for Devanagari, Arabic, and CJK.
* [x] **2.5 Kinetic Animations (`AnimationCurves.ts`):** Implement `spring-pop`, `blur-rise`, `slide-up`, `chisel-up`, `cross-dissolve`, active-word color flips, smoothly interpolating sliding highlight pills (`slidingSweep`), and procedural sparkle glint particles.
* [x] **2.6 Preset Store & Custom Assets (`presets_io.rs` & `useStyleStore.ts`):** Bundle open-source display/script/Noto fonts in `assets/fonts/`, implement 16 starter presets covering all 8 style families, and wire **+ Save Current**, **Import/Export `.json**`, and **+ Import `.ttf`/`.otf`/`.woff2` Font** into `%APPDATA%/CaptionStudio/`.
* [ ] **Phase 2 Verification Gate:** Confirm smooth 60fps playback across 3D extruded, metallic gloss, curved X-Ray, and mixed-script presets with `0%` idle GPU usage when paused.

---

## Phase 3: Offline AI Workers (`faster-whisper` & `NLLB-200`) + Model Manager

* [x] **3.1 Model Manager (`model_manager.rs` & `download_models.py`):** Build resumable local downloader and disk verifier for Whisper (`small`, `large-v3-turbo`, `large-v3`) and `NLLB-200-distilled-600M` stored in `%APPDATA%/CaptionStudio/models/`, plus a compact `Models` status modal in `TopBar`.
* [x] **3.2 Ephemeral Transcription Worker (`transcribe_worker.py`):** Implement CLI script that extracts `16kHz` mono WAV via FFmpeg, runs `faster-whisper` (`float16` CUDA / `int8` CPU) with `word_timestamps=True` and `vad_filter=True`, streams JSON progress lines to `stdout`, writes output JSON, deletes temp WAV, and exits immediately (`exit 0`).
* [x] **3.3 Ephemeral Translation Worker (`translate_worker.py`):** Implement CLI script using `ctranslate2` + `NLLB-200-distilled-600M` to translate segments across 200 languages offline, proportionally realigning word timestamps across each phrase and supporting **Bilingual Dual-Line** stacked output.
* [x] **3.4 Rust Subprocess Bridge (`ai_workers.rs`):** Implement Tauri async commands to spawn/kill Python worker processes, stream live progress percentages to the UI, and populate `useTranscriptStore.ts` upon completion.
* [ ] **Phase 3 Verification Gate:** Run end-to-end transcription and translation on a test video; verify via Windows Task Manager that the Python process exits completely and releases 100% of AI RAM/VRAM once finished.

---

## Phase 4: Frame-Accurate FFmpeg Exporter

* [x] **4.1 FFmpeg Detection & Hardware Probe (`ffmpeg_export.rs`):** Locate bundled static `ffmpeg.exe` and probe hardware encoders (`h264_nvenc` / `hevc_nvenc` vs. `libx264` fallback).
* [x] **4.2 Deterministic Frame Readback (`FrameExporter.ts`):** Implement offscreen/full-resolution frame stepping (`t = frameIndex / fps`), reading raw RGBA buffers via `gl.readPixels` and streaming frames over stdin to Rust FFmpeg without accumulating frames in RAM.
* [x] **4.3 Multi-Format Export Modal:** Support exporting:
* Burned-in `.mp4` (original audio muxed at `192k` AAC).
* Transparent Caption Overlay `.mov` (`prores_ks` 4444 / PNG alpha channel).
* Standard `.srt` and `.vtt` subtitle files.
* Portable `.json` style preset file.


* [ ] **Phase 4 Verification Gate:** Export both a burned-in `.mp4` and a transparent `.mov` overlay and verify exact 1:1 visual parity with the live WebGL preview.

---

## Phase 5: Depth Masking (`MODNet`) & Full 59-Template Pack

* [x] **5.1 Foreground Segmentation Worker (`segment_worker.py`):** Implement on-demand `onnxruntime` + `MODNet` (~25 MB) matte generator triggered only when `compositing.behindSubject === true`, caching a compressed alpha track in temp storage before exiting.
* [x] **5.2 Depth-Layered Compositing:** Update `CaptionScene.ts` to sandwich WebGL captions between the background video frame and the foreground speaker alpha matte for `behind-head-bold` presets.
* [x] **5.3 Complete 59-Template Library (`builtinPresets.ts`):** Populate all 59 curated JSON style presets across all 8 archetypes (`3D & Pop`, `Script & Editorial`, `Metallic & Luxe`, `Neon & Cyber`, `Wireframe & Curved`, `Depth & Blend`, `Clean & Minimal`) with accurate preview thumbnails.

---

## Phase 6: Real Offline Whisper Wiring & Portable Project Management (`.capproj`)

* [x] **6.1 Remove Mock Transcripts:** Deleted `src/data/mockTranscript.ts`, extracted `SUPPORTED_LANGUAGES` to `src/data/languages.ts`, and initialized `useTranscriptStore.ts` with empty arrays (`words: []`, `segments: []`).
* [x] **6.2 Real Offline Whisper Guard & CTAs:** Wired prominent **Generate Captions** buttons in `TopBar`, the `Transcript` tab, and empty `BottomTimeline` state. Added Whisper model presence checks in both `useModelStore.ts` and `ai_workers.rs` (`%APPDATA%/CaptionStudio/models/whisper/`); if missing, `ModelsModal` opens automatically with a clear download prompt and never falls back to mock text.
* [x] **6.3 Project Schema (`src/types/project.ts`):** Defined portable JSON `.capproj` `schemaVersion: 1` schema storing project metadata, `videoPath`, `aspectRatio`, `captionPosition`, full transcript & translation data, `activePresetId`, and unsaved `styleOverrides`.
* [x] **6.4 Rust Persistence (`src-tauri/src/commands/projects_io.rs`):** Implemented Tauri v2 save/open dialogs for `.capproj` files, `%APPDATA%/CaptionStudio/recent_projects.json` index (max 20 entries), rename, duplicate, remove-from-list, and missing video existence checks.
* [x] **6.5 Project UI, Relink Banner & Auto-Save:** Added compact Project Dropdown/Switcher in `TopBar` (with unsaved `*` indicator and `Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` shortcuts), `RecentProjectsModal`, inline **Relink Video** banner in `CenterViewport` for moved/missing source videos, and 2-second debounced auto-save once saved to disk.