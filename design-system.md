# `design-system.md` — Offline 3D AI Caption Studio

## 1. Core Aesthetic Direction

A high-density, flat, distraction-free dark Non-Linear Editor (NLE) workspace modeled after **DaVinci Resolve** and **Linear**. Every pixel serves media inspection, typography tuning, or timeline precision—never decorative UI chrome.

---

## 2. Strict Anti-"AI Slop" Prohibitions

Antigravity must strictly avoid generic AI-generated web patterns across all components:

* **NO** purple, indigo, or cyan-blue gradients on buttons, headers, borders, or backgrounds.
* **NO** glassmorphism (`backdrop-filter: blur`), translucent floating cards, or blurred overlays on docked panels.
* **NO** heavy drop shadows (`shadow-lg`, `shadow-xl`, `shadow-2xl`) on UI panels or inputs; separate panes exclusively with `1px` hairline borders.
* **NO** oversized border radii (`rounded-xl`, `rounded-2xl`, `rounded-full` pill buttons for standard actions). Enforce `rounded` (`4px`) for controls/inputs and `rounded-md` (`6px`) for cards/modals.
* **NO** decorative emojis, marketing taglines, or oversized illustrated empty states.
* **NO** springy/bouncy CSS transitions on UI panels. Use instant state changes or crisp `100ms ease-out` transitions.

---

## 3. Color Palette (Obsidian Studio Tokens)

Define these exact tokens in `tailwind.config.ts` and CSS custom properties:

| Token | Hex / Value | Usage |
| --- | --- | --- |
| `--bg-canvas` | `#0B0C0E` | Deepest background behind the video preview stage and timeline track |
| `--bg-panel` | `#121418` | Docked sidebars (`LeftPresetDock`, `RightInspector`) and `TopBar` |
| `--bg-control` | `#1A1D24` | Input fields, `ScrubInput`, dropdowns, inactive segmented tabs |
| `--bg-control-hover` | `#222630` | Hover state for controls, preset cards, and timeline word pills |
| `--border-hairline` | `rgba(255, 255, 255, 0.07)` | Primary `1px` structural dividers between all panels and rows |
| `--border-active` | `rgba(255, 255, 255, 0.16)` | Focused inputs, hovered cards, and timeline selection outlines |
| `--text-primary` | `#F3F4F6` | Active tab labels, numeric values, transcript text, headings |
| `--text-secondary` | `#8B92A0` | Inspector property labels, inactive tabs, metadata |
| `--text-muted` | `#525866` | Disabled states, placeholders, secondary timecode ticks |
| `--accent-primary` | `#F59E0B` | Active preset border ring, playhead needle, active tab underline, primary CTA |
| `--accent-primary-hover` | `#D97706` | Primary CTA hover (`Export` button) |
| `--status-ready` | `#10B981` | CUDA GPU active badge, downloaded model indicator |
| `--status-danger` | `#EF4444` | Delete preset, cancel render, error alert |

---

## 4. Typography & Numeric Rules

* **UI Font Family:** `'Inter', -apple-system, BlinkMacSystemFont, sans-serif`
* Panel / Section Headers: `11px` uppercase, `font-weight: 600`, `letter-spacing: 0.06em`, color `#8B92A0`.
* Inspector Property Labels: `12px`, `font-weight: 400`, color `#8B92A0`.
* Interactive Control Text: `12px`, `font-weight: 500`, color `#F3F4F6`.


* **Monospace Data Font:** `'JetBrains Mono', 'Cascadia Code', monospace`
* **Mandatory Rule:** Apply `font-variant-numeric: tabular-nums` to every timecode (`00:01:14.08`), X/Y/Z coordinate, angle, pixel value, and percentage so layout widths never jitter while scrubbing.



---

## 5. 3-Pane NLE Workspace Architecture

```text
+-----------------------------------------------------------------------+
| TopBar (40px height, border-b hairline)                               |
+---------------+---------------------------------------+---------------+
|               |                                       |               |
| LeftPreset    | CenterViewport (72% height)           | Right         |
| Dock          | - Aspect Stage (9:16 / 16:9 / 1:1)    | Inspector     |
| (260px width) | - Safe-Zone Guide Overlay             | (280px width) |
|               | - Transport Bar (36px height)         |               |
| - Search      +---------------------------------------+ - Style       |
| - Categories  | BottomTimeline (28% height)           | - 3D & Motion |
| - 2-Col Grid  | - Playhead Needle (#F59E0B)           | - Transcript  |
| - Import Bar  | - Clickable / Splittable Word Blocks  | - Translate   |
+---------------+---------------------------------------+---------------+

```

### Pane Specifications

1. **`TopBar` (`40px` fixed height):**
* Left: App mark + `Import Video` (`#1A1D24` button) + loaded file badge (`clip_01.mp4 · 1080×1920 · 60fps` in `11px` mono).
* Center: Aspect Ratio segmented switcher (`9:16`, `16:9`, `1:1`) + `Safe Zones` toggle button.
* Right: Hardware/Model pill (`CUDA · Large-v3-Turbo` with `6px` `#10B981` dot) + `Models` button + `Export` primary button (`#F59E0B` fill, `#0B0C0E` bold text).


2. **`LeftPresetDock` (`260px` fixed width):**
* Top: `28px` compact search input + horizontal scrollable category filter chips (`All`, `3D & Pop`, `Script`, `Metallic`, `Neon`, `Curved`, `Depth`, `Clean`, `Custom`).
* Body: `2-column` grid (`gap: 6px`, `padding: 8px`) of `PresetCard` tiles.
* Bottom Footer (`36px` fixed height, `border-t` hairline): 3 equal compact action buttons (`+ Save`, `Import JSON`, `+ Font`).


3. **`CenterViewport` & `BottomTimeline`:**
* **Viewport:** Centered video stage bounded by `1px` hairline border against `#0B0C0E` canvas. Includes draggable caption position gizmo and optional semi-transparent TikTok/Reels/Shorts UI safe-zone lines (`1px` dashed `rgba(255,255,255,0.22)`).
* **Transport Bar (`36px` height):** Play/Pause (`Space`), Frame Back/Forward (`Left`/`Right` arrow), current timecode / total duration in `JetBrains Mono`.
* **Timeline:** Horizontal time-scaled track with a `1.5px` `#F59E0B` playhead line. Words render as compact `#1A1D24` pills (`24px` height, `4px` radius) sized to `[start, end]` duration; active spoken word highlights with `#F59E0B` border.


4. **`RightInspector` (`280px` fixed width):**
* Top: 4 equal segmented tabs (`Style`, `3D & Motion`, `Transcript`, `Translate`), `32px` height, active tab marked by a `2px` `#F59E0B` bottom indicator.
* Body: Collapsible `1px`-bordered property sections (`Typography`, `Surface & Fill`, `3D Extrusion`, `Active Word`, `Animation`) with `8px` internal padding.



---

## 6. Core UI Control Contracts

### A. `ScrubInput` (Blender-Style Numeric Control)

Replace bulky range sliders with compact scrubbable numeric inputs across the entire Inspector:

* **Dimensions:** `26px` height, `4px` border radius, `#1A1D24` background, `1px` hairline border.
* **Interaction:**
* **Horizontal Drag:** Clicking and dragging left/right smoothly increments/decrements the value (`cursor: ew-resize`).
* **Modifier Keys:** Hold `Shift` while dragging for `0.1x` fine precision; `Alt + Click` resets to the preset's default value.
* **Exact Entry:** Double-clicking (or single-clicking without drag) focuses an inline `JetBrains Mono` text input for typing exact numbers.


* **Layout:** Optional unit suffix (`px`, `°`, `%`, `ms`) aligned right in `#525866`.

### B. `InspectorRow`

Standardized property row for dense alignment:

* **Height:** `26px` minimum, `4px` vertical gap between rows.
* **Grid:** `grid-template-columns: 42% 58%`, vertically centered.
* **Left Column:** Single-line truncated `12px` label (`#8B92A0`), never wrapping onto two lines.
* **Right Column:** Full-width `ScrubInput`, `Select`, `ColorSwatch`, or compact `Toggle`.

### C. `PresetCard`

* **Layout:** Aspect `16:10` dark preview stage (`#090A0D`) showing a crisp static/SVG preview of the template's typography, gradient/glow, and 3D depth, paired with a `22px` footer bar containing the template name (`11px`, `#F3F4F6`, single-line ellipsis).
* **States:**
* Default: `1px solid rgba(255, 255, 255, 0.07)`
* Hover: `1px solid rgba(255, 255, 255, 0.18)`
* Selected: `1.5px solid #F59E0B` + subtle `rgba(245, 158, 11, 0.08)` footer tint.



---

## 7. UI Performance & Responsiveness Rules

1. **Zero Idle Animations:** No pulsing badges, animated gradients, or idle CSS keyframes when workers are inactive.
2. **Virtualized Transcript List:** Render the `Transcript` tab using window virtualization so 30-minute videos (4,000+ words) scroll at a locked 60fps with minimal DOM nodes.
3. **Transient State Updates:** During video playback, update playhead position and active timeline word highlight via direct DOM refs / Zustand transient selectors rather than triggering React tree re-renders on every frame.