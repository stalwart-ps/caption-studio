---
name: phase-builder
description: Executes a single implementation phase from tasks.md while enforcing spec.md and design-system.md
---

# Phase Builder

Use this skill to execute exactly one requested implementation phase from `tasks.md` in the Offline 3D AI Caption Studio repository.

## Workflow

1. **Read Specifications First**
   - Before writing or modifying any code, read:
     - `@spec.md` (architecture, directory structure, schemas, worker contracts)
     - `@design-system.md` (Obsidian NLE tokens, anti-slop prohibitions, control contracts, UI perf rules)
     - `@tasks.md` (current checklist state and the requested phase's Verification Gate)
   - Also adhere to all non-negotiable rules in `AGENTS.md`.

2. **Scope Strictly to Unchecked Tasks in the Requested Phase**
   - Identify the single requested phase (e.g., Phase 1, Phase 2, etc.).
   - List only the unchecked `[ ]` items belonging to that phase.
   - Do **not** implement tasks from future phases or modify unrelated completed work.
   - Preserve non-negotiable constraints while implementing:
     - Obsidian NLE aesthetic (`#0B0C0E`, `#121418`, `#1A1D24`, `#F59E0B`, `1px` hairline borders, `Inter` + `JetBrains Mono` `tabular-nums`; no gradients, glassmorphism, or heavy drop shadows).
     - Ephemeral Python CLI workers that exit immediately after emitting results (no resident Whisper, NLLB, or ONNX models).
     - On-demand Three.js rendering (no infinite `requestAnimationFrame` loop while playback is paused).

3. **Run Syntax & Build Verification**
   - Run the verification commands appropriate for every language touched in the phase:
     - **Frontend / TypeScript:** `npx tsc --noEmit` and `npm run build` (or Vite build command configured in `package.json`).
     - **Rust / Tauri:** `cargo check` (inside `src-tauri/`), and `cargo tauri dev` / build verification when required by the phase's Verification Gate.
     - **Python Workers:** `python -m py_compile <script.py>` for all added or modified scripts in `python-workers/`.
   - Verify the requested phase's **Verification Gate** criteria from `tasks.md`. Fix any errors before finishing.

4. **Update `tasks.md` and Report**
   - Update completed checkboxes from `[ ]` to `[x]` in `tasks.md` (including the phase's Verification Gate box only after it actually passes).
   - Provide a concise summary listing:
     - Tasks completed and files created/modified.
     - Exact verification commands run and their results.
     - Any remaining manual checks (e.g., GUI/Task Manager checks) or blockers, if applicable.
