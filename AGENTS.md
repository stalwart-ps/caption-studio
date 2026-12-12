# AGENTS.md — Offline 3D AI Caption Studio

All sessions working in this repository must read and follow [spec.md](spec.md), [design-system.md](design-system.md), and [tasks.md](tasks.md).

## Non-Negotiable Architecture & Engineering Rules

### 1. Obsidian NLE Aesthetic (`@design-system.md`)
- Strictly enforce the flat, high-density dark studio palette:
  - App canvas: `#0B0C0E` (`--bg-canvas`)
  - Docked panels (`LeftPresetDock`, `RightInspector`, `TopBar`): `#121418` (`--bg-panel`)
  - Controls / inputs / inactive tabs: `#1A1D24` (`--bg-control`), hover `#222630` (`--bg-control-hover`)
  - Hairline borders: `1px solid rgba(255, 255, 255, 0.07)` (`--border-hairline`), active `1px solid rgba(255, 255, 255, 0.16)` (`--border-active`)
  - Primary text: `#F3F4F6`, secondary labels: `#8B92A0`, muted: `#525866`
  - Accent: `#F59E0B` amber (hover `#D97706`) for active playhead, selected preset ring, active tab underline, and primary CTA
- Enforce typography: `Inter` for UI labels/headers and `JetBrains Mono` with `font-variant-numeric: tabular-nums` for all timecodes, coordinates, angles, pixel values, and percentages.
- Enforce control geometry: `rounded` (`4px`) for controls/inputs, `rounded-md` (`6px`) for cards/modals, compact `26px` `InspectorRow` (`42% / 58%` grid), and `ScrubInput` over bulky range sliders.
- **Strictly forbidden:**
  - **NO** purple, indigo, or cyan-blue gradients on buttons, headers, borders, or backgrounds.
  - **NO** glassmorphism (`backdrop-filter: blur`), translucent floating cards, or blurred overlays on docked panels.
  - **NO** heavy drop shadows (`shadow-lg`, `shadow-xl`, `shadow-2xl`) on UI panels or inputs.
  - **NO** oversized border radii (`rounded-xl`, `rounded-2xl`, `rounded-full` for standard buttons).
  - **NO** decorative emojis, marketing taglines, or idle CSS animations/pulsing badges.

### 2. Zero Zombie RAM/VRAM (Ephemeral AI Workers)
- **Never** keep Whisper (`faster-whisper`), NLLB (`NLLB-200-distilled-600M`), or ONNX (`MODNet`) models loaded in background memory during editing.
- All AI inference must run inside short-lived Python CLI subprocesses (`python-workers/transcribe_worker.py`, `translate_worker.py`, `segment_worker.py`) spawned on demand by Tauri Rust commands.
- Each worker must load weights, stream JSON progress lines to `stdout`, write final output to disk (and clean up temp files such as extracted `.wav`), and **exit immediately** (`exit 0`) so Windows reclaims 100% of CPU RAM and GPU VRAM.

### 3. On-Demand WebGL Rendering (No Idle 60fps Loop)
- **Never** run an infinite 60fps `requestAnimationFrame` loop when video playback is paused.
- Halt the Three.js render loop completely while paused (`0%` idle GPU usage).
- Render Three.js frames strictly on demand: video playback/`timeupdate` ticks, timeline scrubbing, window resize, or caption style/transcript mutations.
- Use Tauri `convertFileSrc()` zero-copy streaming for `<video>` playback (never load video files into JS `ArrayBuffer` memory) and Zustand transient subscriptions to avoid React tree re-renders during playback.

### 4. Strict Phased Execution (`@tasks.md`)
- Execute **only** the single phase explicitly requested by the user—do not jump ahead or implement tasks from later phases.
- Check off completed tasks by changing `[ ]` to `[x]` in `tasks.md` as they are completed.
- Run and pass the requested phase's **Verification Gate** before finishing the phase and reporting completion.
