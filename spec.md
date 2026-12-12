# `spec.md` — Offline 3D AI Caption Studio

## 1. Product Overview & Core Principles

A fast, lightweight, 100% offline Windows desktop application for generating, styling, translating, and rendering 2D and true 3D animated captions onto videos.

### Non-Negotiable Engineering Constraints

1. **Offline-First & Zero Cloud Dependencies:** Speech-to-text, 200-language translation, foreground subject segmentation, font rendering, and video encoding run locally on Windows 10/11.
2. **Zero Zombie RAM/VRAM:** AI models must never stay resident in background memory during editing. All AI inference runs inside short-lived Python CLI subprocesses that load weights, emit progress/results, and exit immediately so Windows reclaims 100% of RAM and VRAM.
3. **Low Idle Footprint:** Built with **Tauri v2 (Rust + Windows WebView2)** instead of Electron. Target idle memory footprint: **under 100 MB** when no video is playing.
4. **1:1 Preview-to-Export Parity:** Live preview and final video export share the exact same **Three.js + WebGL** rendering pipeline.
5. **Anti-"AI Slop" Studio UI:** Dense, flat, distraction-free dark NLE interface inspired by **DaVinci Resolve** and **Linear**.

---

## 2. Tech Stack & System Architecture

| Layer | Technology | Rationale |
| --- | --- | --- |
| **Desktop Shell & IPC** | **Tauri v2 (Rust)** + Windows WebView2 | ~60 MB idle RAM, native Windows file dialogs, zero-copy `asset://` video streaming, subprocess management. |
| **Frontend & State** | **React 18 + TypeScript + Tailwind CSS + Zustand** | Fast reactive inspector updates; Zustand transient subscriptions avoid React re-renders during playback. |
| **2D / 3D Caption Renderer** | **Three.js + `troika-three-text**` | Off-thread Web Worker SDF font parsing, true 3D extrusion/rotation, curved text paths, custom GLSL shaders, RTL/Indic glyph shaping. |
| **Speech-to-Text Worker** | **Python 3.11+ (`faster-whisper` / CTranslate2)** | Word-level timestamps across 99 languages; INT8 CUDA/CPU execution; exits immediately upon completion. |
| **Translation Worker** | **Python 3.11+ (`ctranslate2` + `NLLB-200-distilled-600M`)** | Offline translation across 200 languages with phrase-level/proportional timing realignment. |
| **Depth Mask Worker (Optional)** | **Python 3.11+ (`onnxruntime` + `MODNet`)** | Generates foreground speaker alpha mattes for behind-subject caption templates. |
| **Media & Export Engine** | **FFmpeg (bundled static binary)** | Audio extraction (`16kHz mono WAV`), hardware-accelerated `h264_nvenc`/`hevc_nvenc` or `libx264` encoding, transparent `.mov` overlay export. |

### Performance & Memory Architecture

* **Ephemeral Worker Lifecycle:**
1. User clicks **Generate Captions** or **Translate**.
2. Tauri spawns `python workers/transcribe_worker.py --input ... --model ...`.
3. Worker streams JSON status lines (`{"progress": 42, "stage": "transcribing"}`) to `stdout` and writes the final transcript JSON to a temp file.
4. Worker process exits (`exit 0`), immediately releasing all PyTorch/CTranslate2 CPU and GPU memory.


* **Lazy GPU Render Loop:**
* When video playback is **paused**, the Three.js `requestAnimationFrame` loop is completely halted (`0%` idle GPU usage).
* A single frame render is triggered only on: video `timeupdate`/playback ticks, timeline scrubbing, window resize, or style state mutations.


* **Zero-Copy Video Streaming:**
* Videos are streamed directly from disk via Tauri's `convertFileSrc()` asset protocol into an HTML5 `<video>` element—never read into JS `ArrayBuffer` memory.



---

## 3. Repository & Directory Structure

```text
caption-studio/
├── spec.md                         # Master architecture & design specification
├── package.json
├── tsconfig.json
├── tailwind.config.ts
├── index.html
├── src/                            # React + Three.js Frontend
│   ├── main.tsx
│   ├── App.tsx
│   ├── types/
│   │   ├── project.ts              # Portable .capproj v1 project schema & recent index types
│   │   ├── transcript.ts           # Word, Segment, Track, Language types
│   │   └── preset.ts               # CaptionStylePreset v2 schema
│   ├── store/
│   │   ├── useProjectStore.ts      # Media path, aspect ratio, timeline zoom, playhead
│   │   ├── useTranscriptStore.ts   # Original & translated segments, active selection
│   │   └── useStyleStore.ts        # Active preset, overrides, custom preset library
│   ├── engine/
│   │   ├── CaptionScene.ts         # Three.js WebGLRenderer, Orthographic/Perspective camera
│   │   ├── TextMeshBuilder.ts      # Troika SDF + 3D ExtrudeGeometry + Curved Path builder
│   │   ├── Shaders.ts              # Metallic gradient, gloss sweep, glitch, difference blend
│   │   ├── LayoutEngine.ts         # Word grouping, staggered trios, pyramid, RTL & line breaks
│   │   ├── AnimationCurves.ts      # Spring-pop, blur-rise, flicker, sliding pill interpolation
│   │   └── FrameExporter.ts        # Deterministic frame-by-frame RGBA pipe to Tauri/FFmpeg
│   ├── components/
│   │   ├── layout/
│   │   │   ├── TopBar.tsx          # Import media, aspect ratio switcher, Export button, Settings
│   │   │   ├── LeftPresetDock.tsx  # Category tabs, preset preview cards, Import JSON/Font
│   │   │   ├── CenterViewport.tsx  # Video + WebGL canvas overlay + safe-zone guides
│   │   │   ├── BottomTimeline.tsx  # Waveform bar + clickable/splittable word blocks
│   │   │   └── RightInspector.tsx  # Tabs: Style | 3D & Motion | Transcript | Translate
│   │   └── controls/
│   │       ├── ScrubInput.tsx      # Blender-style click-and-drag numeric input
│   │       ├── ColorStopEditor.tsx # Solid & multi-stop metallic gradient picker
│   │       └── FontPicker.tsx      # Bundled + custom %APPDATA% fonts + Noto fallback status
│   └── presets/
│       └── builtinPresets.ts       # Built-in JSON templates covering all 8 style families
├── src-tauri/                      # Rust Tauri v2 Backend
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       ├── main.rs
│       ├── commands/
│       │   ├── ai_workers.rs       # Spawn/cancel Python workers, stream stdout progress
│       │   ├── ffmpeg_export.rs    # Pipe raw RGBA frames from WebGL -> FFmpeg stdin
│       │   ├── presets_io.rs       # Read/write custom JSON presets & .ttf/.otf fonts
│       │   ├── projects_io.rs      # Save/load .capproj files & recent_projects.json index
│       │   └── model_manager.rs    # Download/verify Whisper & NLLB weights in %APPDATA%
├── python-workers/                 # Ephemeral Offline AI CLI Scripts
│   ├── requirements.txt
│   ├── transcribe_worker.py        # FFmpeg audio extract -> faster-whisper word timestamps
│   ├── translate_worker.py         # CTranslate2 NLLB-200 batch translation + timing sync
│   ├── segment_worker.py           # Optional ONNX MODNet foreground mask generator
│   └── download_models.py          # Resumable HuggingFace model downloader
└── assets/
    └── fonts/                      # Bundled open-source display, script & Noto fallback fonts

```

---

## 4. Unified Caption Style JSON Schema (`v2`)

Every built-in template, user-customized preset, and imported/exported `.json` style file conforms to this schema:

```typescript
export type StyleCategory =
  | '3D & Pop'
  | 'Script & Editorial'
  | 'Metallic & Luxe'
  | 'Neon & Cyber'
  | 'Wireframe & Curved'
  | 'Depth & Blend'
  | 'Clean & Minimal'
  | 'Custom';

export interface CaptionStylePreset {
  schemaVersion: 2;
  id: string;
  name: string;
  category: StyleCategory;
  isBuiltIn?: boolean;

  layout: {
    mode: 'single-word' | 'phrase-flow' | 'stacked-trio' | 'side-justified' | 'pyramid';
    maxWordsPerGroup: number;           // 1 to 8
    maxLines: number;                   // 1 to 3
    alignment: 'center' | 'left' | 'right' | 'center-stagger';
    position: { x: number; y: number }; // Normalized -0.5 to 0.5 (0,0 = center)
    lineHeight: number;                 // Multiplier, e.g., 1.15
    curveArcDeg: number;                // 0 = flat, -180 to 180 = cylindrical arc
    perspective3D: {
      enabled: boolean;
      fov: number;                      // e.g., 45
      rotateX: number;                  // Degrees (-60 to 60)
      rotateY: number;                  // Degrees (-60 to 60)
      rotateZ: number;                  // Degrees (-45 to 45)
    };
  };

  typography: {
    primary: {
      fontFamily: string;
      fontWeight: number;
      fontSize: number;                 // Base px at 1080p reference height
      casing: 'UPPERCASE' | 'lowercase' | 'Title Case' | 'as-spoken';
      letterSpacing: number;            // em units
      italic: boolean;
      stripPunctuation: boolean;
    };
    accentKeyword: {
      enabled: boolean;
      trigger: 'active-word' | 'longest-word' | 'numbers-and-caps' | 'every-nth';
      nthInterval?: number;
      fontFamily: string;               // e.g., cursive script paired with condensed sans
      fontSizeScale: number;            // e.g., 1.35
      casing: 'UPPERCASE' | 'lowercase' | 'Title Case' | 'as-spoken';
      offsetY: number;                  // px offset for overlapping script styles
      rotateDeg: number;                // Slight tilt for script accents
    };
  };

  surface: {
    fillType: 'solid' | 'linear-gradient' | 'metallic-chrome' | 'hollow-wireframe';
    colors: string[];                   // 1 hex for solid, 2-4 stops for gradient/metallic
    gradientAngleDeg: number;
    glossSweep: {
      enabled: boolean;
      speed: number;
      intensity: number;
    };
    stroke: {
      width: number;                    // 0 = none
      color: string;
      secondaryWidth?: number;          // Optional outer double-stroke
      secondaryColor?: string;
    };
    extrusion3D: {
      enabled: boolean;
      depth: number;                    // 3D extrusion thickness in px
      bevelSize: number;
      sideColor: string;                // Darker shaded side wall color
      lightAngleDeg: number;
    };
    shadow: {
      blur: number;
      offsetX: number;
      offsetY: number;
      color: string;
    };
    glow: {
      enabled: boolean;
      blur: number;
      color: string;
      flicker?: boolean;
    };
    glitchRGB: {
      enabled: boolean;
      offsetPx: number;
    };
    blendMode: 'normal' | 'difference' | 'screen' | 'overlay';
  };

  activeWord: {
    highlightMode: 'none' | 'color-flip' | 'scale-pop' | 'accent-font-swap' | 'glow-pulse';
    fillColor: string;
    strokeColor?: string;
    scale: number;                      // e.g., 1.15
    pill: {
      enabled: boolean;
      slidingSweep: boolean;            // Smooth spring interpolation between words
      color: string;
      paddingX: number;
      paddingY: number;
      borderRadius: number;
    };
  };

  compositing: {
    behindSubject: boolean;             // Uses local ONNX segmentation matte
  };

  animation: {
    entrance: 'none' | 'spring-pop' | 'blur-rise' | 'slide-up' | 'cross-dissolve' | 'chisel-up';
    durationMs: number;
    sparkleParticles: boolean;          // Procedural glint stars on luxury presets
  };
}

```

---

## 5. The 8 Template Archetypes (Covering All 59 Reference Styles)

The rendering engine supports 8 foundational archetypes so all 59 visual presets—and any user-modified variant—render natively:

1. **Mixed-Font & Script-Accent Stacks** (`script-accent-stack`, `swash-script-pair`, `trio-cursive-stack`, `crimson-script-overlap`, `mixed-type-reveal`, `editorial-swash-depth`, `amber-neon-script`, `cyan-script-parallax`, `cinematic-gold-script`)
* Pairs a bold condensed sans or luxury serif `primary` font with an overlapping cursive script `accentKeyword` font (`Caveat`, `Great Vibes`, `Alex Brush`, `Pacifico`) offset vertically (`offsetY: -12`) with slight rotation.


2. **Trio & Architectural Stacks** (`staggered-hero-trio`, `trio-case-stack`, `apple-crimson-trio`, `cinematic-gold-trio`, `editorial-type-stack`, `scarlet-vibes-stack`, `chroma-stack-pro`, `side-justified-block`, `stacked-reveal`, `real-estate-pyramid-blur`)
* Multi-line 3-word blocks using `stacked-trio`, `pyramid`, or `side-justified` auto-scaling line widths with `blur-rise` or staggered vertical entrance.


3. **3D Extruded & Volumetric Pop** (`ranveer-3d-pop`, `capcut-viral-3d`, `volumetric-shadow-yellow`, `chisel-word-up`, `yellow-spoken-pop`, `sentence-pop-yellow`, `karaoke-pop-spring`, `cyan-rise-bounce`)
* Heavy display fonts (`Montserrat Black`, `Anton`) with true 3D `extrusion3D` depth, directional lighting, and spring-overshoot word pops.


4. **Metallic, Liquid Gold & Gloss Sweeps** (`metallic-chrome-italic`, `liquid-gold-zoom`, `shiny-cyan-sweep`, `crimson-gloss-reveal`, `editorial-sparkle-luxe`, `editorial-gold-stack`, `editorial-gold-minimal`)
* Multi-stop metallic shaders (`#FFF6D6` -> `#D4AF37` -> `#8A5A00`), animated diagonal specular gloss sweep, and optional procedural sparkle glints.


5. **Neon Glow, Glitch & Cyber** (`beast-red-glow`, `orange-glow`, `purple-glow`, `amber-velocity-glow`, `flicker-neon-amber`, `neon-pulse-cycle`, `cosmic-gold-glitch`, `cyber-electric-gradient`, `electric-blue-editorial`)
* Dual-pass Gaussian outer glow shader, RGB chromatic aberration channel splitting (`glitchRGB`), and voltage flicker curves.


6. **Hollow Wireframe, X-Ray & Curved Paths** (`red-hollow-mask`, `xray-keyword-flow`, `perspective-xray`, `perspective-xray-yellow`, `wireframe-lavender-stack`, `lime-curve-xray`)
* `hollow-wireframe` stroke-only rendering, 3D `perspective3D` plane tilt (`rotateX`/`rotateY`), and cylindrical `curveArcDeg` warping.


7. **Depth-Masked & Blend-Mode Overlays** (`behind-head-bold`, `difference-blend`, `crimson-block-overlay`, `red-brush-split`)
* `behindSubject: true` composites the WebGL caption layer *behind* the extracted foreground speaker matte; `difference` blend mode inverts text luminosity against the underlying video frame.


8. **Clean Editorial, Apple & Pill Sweeps** (`apple-clean`, `street-interview-clean`, `sweep-highlight`, `smooth-cross-reveal`, `red-italic-reveal`, `crimson-editorial-depth`)
* Crisp geometric sans/serif typography (`Inter`, `Playfair Display`), zero heavy borders, subtle ambient shadow, or a smoothly gliding `slidingSweep` rounded highlight pill.



---

## 6. 3D & 2D GPU Rendering Pipeline (`Three.js`)

### Scene Composition & Coordinate System

* **Reference Resolution:** All typography sizes, strokes, and 3D depths are authored against a normalized `1080px` vertical reference height and scaled automatically to any aspect ratio (`9:16` `1080x1920`, `16:9` `1920x1080`, `1:1` `1080x1080`) so presets look identical across portrait and landscape videos.
* **Dual Rendering Path:**
* **Standard & Curved SDF Path (`troika-three-text`):** Used when `extrusion3D.enabled === false`. Parses `.ttf`/`.otf`/`.woff` in a Web Worker, supports `curveRadius` for curved X-Ray styles, sharp vector outlines, and custom fragment shaders (metallic gradients, gloss sweep, RGB glitch).
* **True 3D Extruded Mesh Path (`THREE.ExtrudeGeometry` + `opentype.js`):** Used when `extrusion3D.enabled === true`. Generates beveled 3D glyph geometries cached in an LRU glyph-geometry map (`max 256 glyphs`) so word transitions require zero geometry rebuilds.



### Multilingual Font Fallback & RTL Support

* **Bundled Base + Fallback Fonts (`assets/fonts/`):**
* Latin Display/Editorial/Script: `Montserrat`, `Anton`, `Inter`, `Cinzel`, `Playfair Display`, `Bebas Neue`, `Space Grotesk`, `Caveat`, `Great Vibes`, `Alex Brush`.
* Script Fallbacks: `Noto Sans Devanagari` (Hindi/Marathi), `Noto Naskh Arabic` (Arabic/Urdu), `Noto Sans CJK` (Japanese/Korean/Chinese).


* **Automatic Glyph Fallback:** If a transcript contains characters outside the active font's Unicode range, `LayoutEngine` automatically switches that segment's font stack to the matching `Noto` fallback font and activates `direction: 'rtl'` for Arabic/Urdu/Hebrew scripts.
* **Custom User Fonts:** Users can drop `.ttf`, `.otf`, or `.woff2` files into `%APPDATA%/CaptionStudio/fonts/` (or click **+ Import Font** in the UI) to register them immediately in `FontPicker`.

---

## 7. Offline AI Pipeline & Model Manager

### Storage Directory (`%APPDATA%/CaptionStudio/`)

```text
%APPDATA%/CaptionStudio/
├── models/
│   ├── whisper/          # faster-whisper CTranslate2 models (small, large-v3-turbo, large-v3)
│   ├── nllb/             # ctranslate2 NLLB-200-distilled-600M + sentencepiece.bpe.model
│   └── segmentation/     # modnet_photographic_portrait_matting.onnx (~25 MB)
├── presets/              # User-created and imported .json style presets
├── fonts/                # User-imported .ttf / .otf / .woff2 font files
└── recent_projects.json  # Lightweight index of recent .capproj files (max 20 entries)

```

### Worker Specifications

1. **`transcribe_worker.py`**
* **CLI:** `python transcribe_worker.py --video <path> --model <small|large-v3-turbo|large-v3> --lang <auto|en|hi|...> --device <auto|cuda|cpu> --out <json_path>`
* **Execution:**
1. Extracts `16kHz` mono `pcm_s16le` audio to a temp `.wav` via FFmpeg.
2. Detects CUDA (`ctranslate2.get_cuda_device_count() > 0`); uses `float16` on CUDA or `int8` on CPU.
3. Runs `WhisperModel.transcribe(..., word_timestamps=True, vad_filter=True)`.
4. Writes normalized word-level JSON (`[{ "word": "Hello", "start": 0.42, "end": 0.78, "confidence": 0.96 }]`), deletes temp `.wav`, and exits.




2. **`translate_worker.py`**
* **CLI:** `python translate_worker.py --transcript <json_path> --src <nllb_code> --tgt <nllb_code> --out <json_path>`
* **Execution:**
1. Groups words into natural sentence/phrase segments.
2. Translates segments offline using `ctranslate2.Translator` + `NLLB-200-distilled-600M`.
3. **Timing Realignment:** Because translated word counts differ from source speech, distributes segment `[start, end]` proportionally across translated words by character length—ensuring karaoke/highlight animations remain smoothly synchronized.
4. Supports **Bilingual Dual-Line Mode**: renders original captions on top and translated captions underneath with configurable secondary scale/opacity.




3. **`segment_worker.py` (On-Demand for `behindSubject` Presets)**
* Runs `MODNet` ONNX inference only when the active preset uses `compositing.behindSubject === true`, caching a lightweight compressed alpha video track in temp storage.



---

## 8. Video & Subtitle Export Pipeline

Clicking **Export** opens a compact modal supporting 4 output formats:

1. **Burned-In Video (`.mp4`):**
* Deterministic frame-by-frame loop: seeks `<video>` to `t = frameIndex / fps`, renders the Three.js caption frame at full output resolution (`1080x1920`, `1920x1080`, etc.), reads raw RGBA pixels (`gl.readPixels`), and pipes raw frames over stdin to FFmpeg:
* NVIDIA GPU detected: `-c:v h264_nvenc -preset p5 -cq 19`
* CPU fallback: `-c:v libx264 -preset medium -crf 18`
* Copies original audio stream directly (`-c:a aac -b:a 192k`).




2. **Transparent Caption Overlay (`.mov`):**
* Exports alpha-channel video (`prores_ks -profile:v 4444 -pix_fmt yuva444p10le` or `png` codec in `.mov`) with no background video—ready to drop into DaVinci Resolve, Premiere Pro, or CapCut.


3. **Standard Subtitles (`.srt` / `.vtt`):**
* Exports clean timecoded subtitle files for YouTube/VLC.


4. **Portable Style Preset (`.json`):**
* Exports the active style configuration so users can share or back up custom templates.



---

## 9. UI/UX Specification (Anti-Slop Dark Studio Aesthetic)

### Visual Design Tokens

* **App Canvas:** `#0B0C0E`
* **Docked Panels:** `#121418`
* **Interactive Controls / Inputs:** `#1A1D24` (Hover: `#222630`)
* **Hairline Borders:** `1px solid rgba(255, 255, 255, 0.07)` (No heavy borders, no drop shadows on panels, no glassmorphism, no purple/blue gradients)
* **Primary Text:** `#F3F4F6` | **Muted Labels:** `#8B92A0`
* **Accent Color:** `#F59E0B` (Amber) for active timeline playhead, selected preset ring, and active tab underline.
* **Typography:** `Inter` (`12px` labels, `13px` headers) + `JetBrains Mono` (`font-variant-numeric: tabular-nums`) for all timecodes, coordinates, and numeric parameters.

### 3-Pane NLE Workspace Layout

1. **Top Utility Bar (`40px` height):**
* Left: App title + **Project Switcher** dropdown (`New`, `Open...` `Ctrl+O`, `Save` `Ctrl+S`, `Save As...` `Ctrl+Shift+S`, `Recent Projects...` with unsaved `*` indicator) + **Import Video** button + loaded filename & resolution badge.
* Center: Aspect ratio toggle (`9:16`, `16:9`, `1:1`) + **Safe-Zone Guide** toggle (TikTok/Reels/Shorts UI overlay).
* Right: **Models** status indicator (e.g., `Whisper Large-v3-Turbo Ready`) + primary **Export** button.


2. **Left Preset Dock (`260px` width):**
* Search bar + horizontal scrollable category filter pills (`All`, `3D & Pop`, `Script & Editorial`, `Metallic`, `Neon`, `Curved`, `Clean`, `Custom`).
* 2-column compact preset cards with live miniature preview thumbnails.
* Bottom action row: **+ Save Current** | **Import `.json**` | **Import Font**.


3. **Center Viewport + Magnetic Word Timeline:**
* **Viewport (top 72%):** Centered aspect-ratio stage with HTML5 `<video>`, transparent Three.js WebGL overlay, drag-to-reposition caption gizmo, and transport bar (Play/Pause, Frame Step, Timecode `00:00:14.12`).
* **Timeline (bottom 28%):** Zoomable horizontal track displaying clickable word blocks aligned to timestamps. Includes quick-action pills on hover: **Split Line** (`Enter`), **Merge Next** (`Backspace`), and **Toggle Keyword Accent** (`K`).


4. **Right Inspector (`280px` width):**
* 4 segmented tabs:
* **`Style`:** Font family, weight, size, casing, colors/gradient stops, stroke width, shadow, glow, active-word highlight mode & pill settings.
* **`3D & Motion`:** 3D Extrusion depth/bevel, X/Y/Z perspective tilt, Curve Arc angle, Entrance animation type/duration, Behind-Subject toggle.
* **`Transcript`:** Fast virtualized inline word editor—clicking any word seeks the playhead; editing text updates the WebGL canvas immediately.
* **`Translate`:** Source/Target language dropdowns (200 NLLB languages), **Translate Offline** button, and **Bilingual Dual-Line** toggle.





* **Custom Control Rule:** Use compact `26px`-tall rows with **Blender-style scrubbable numeric inputs** (click-and-drag horizontally to adjust values smoothly, or double-click to type an exact number).

---

## 10. Phased Implementation Plan for Antigravity

Execute the build sequentially in 5 testable milestones:

* **Phase 1 — Tauri v2 Shell & Anti-Slop NLE Workspace:**
Scaffold Tauri v2 + React + TypeScript + Tailwind CSS. Build the 3-pane dark studio layout, `ScrubInput` controls, local video playback via `convertFileSrc`, safe-zone overlays, and interactive timeline loaded with a mock word-timestamp transcript.
* **Phase 2 — Three.js + Troika 3D/2D Caption Engine & Preset System:**
Implement `CaptionScene`, `TextMeshBuilder` (SDF + 3D extrusion + curved paths), `Shaders` (metallic gradient, gloss sweep, glitch, difference blend), and `AnimationCurves`. Wire up the `CaptionStylePreset` v2 store, 16 starter presets across all 8 families, and `.json` / custom font import/export.
* **Phase 3 — Offline AI Workers (`faster-whisper` & `NLLB-200`) + Model Manager:**
Build `transcribe_worker.py`, `translate_worker.py`, and `download_models.py`. Wire Tauri Rust commands to spawn ephemeral subprocesses, stream live progress bars to the UI, and verify 0 MB residual RAM/VRAM after worker exit.
* **Phase 4 — Frame-Accurate FFmpeg Exporter:**
Implement `FrameExporter.ts` and Rust `ffmpeg_export.rs` to pipe raw RGBA WebGL frames into FFmpeg for hardware-accelerated `.mp4` export, transparent `.mov` overlay export, and `.srt`/`.vtt` export.
* **Phase 5 — Depth Masking (`MODNet`) & Full 59-Template Pack:**
Add `segment_worker.py` for `behind-head-bold` compositing and populate `builtinPresets.ts` with all 59 curated templates.