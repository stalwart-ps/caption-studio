import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { BUILTIN_PRESETS } from '@/presets/builtinPresets';
import type { CaptionStylePreset, StyleCategory } from '@/types/preset';
import { fontRegistry, type CustomFontPayload } from '@/engine/FontRegistry';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function clonePreset(preset: CaptionStylePreset): CaptionStylePreset {
  return JSON.parse(JSON.stringify(preset)) as CaptionStylePreset;
}

function normalizePreset(raw: unknown): CaptionStylePreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<CaptionStylePreset>;
  if (candidate.schemaVersion !== 2 || typeof candidate.name !== 'string' || !candidate.layout || !candidate.typography || !candidate.surface) {
    return null;
  }
  return {
    ...candidate,
    id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id : `imported-${Date.now()}`,
    category: candidate.category ?? 'Custom',
    isBuiltIn: false,
  } as CaptionStylePreset;
}

interface StyleState {
  presets: CaptionStylePreset[];
  activePresetId: string;
  activeStyle: CaptionStylePreset;
  selectedCategory: 'All' | StyleCategory;
  searchQuery: string;
  customFonts: CustomFontPayload[];
  ioStatus: string | null;

  selectPreset: (id: string) => void;
  setSelectedCategory: (category: 'All' | StyleCategory) => void;
  setSearchQuery: (query: string) => void;
  updateStyle: (updater: (draft: CaptionStylePreset) => CaptionStylePreset) => void;
  saveCustomPreset: (name: string) => Promise<void>;
  deleteCustomPreset: (id: string) => Promise<void>;
  importPresetFromDisk: () => Promise<void>;
  exportActivePresetToDisk: () => Promise<void>;
  importCustomFontFromDisk: () => Promise<void>;
  hydrateAppDataAssets: () => Promise<void>;
  hydrateProjectStyle: (activePresetId: string, styleOverrides: CaptionStylePreset | null) => void;
  clearIoStatus: () => void;
}

const defaultPreset = BUILTIN_PRESETS[0];

export const useStyleStore = create<StyleState>((set, get) => ({
  presets: BUILTIN_PRESETS,
  activePresetId: defaultPreset.id,
  activeStyle: clonePreset(defaultPreset),
  selectedCategory: 'All',
  searchQuery: '',
  customFonts: [],
  ioStatus: null,

  selectPreset: (id) =>
    set((state) => {
      const found = state.presets.find((p) => p.id === id);
      if (!found) return state;
      return {
        activePresetId: found.id,
        activeStyle: clonePreset(found),
      };
    }),

  setSelectedCategory: (selectedCategory) => set({ selectedCategory }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  clearIoStatus: () => set({ ioStatus: null }),

  updateStyle: (updater) =>
    set((state) => ({
      activeStyle: updater(clonePreset(state.activeStyle)),
    })),

  saveCustomPreset: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const state = get();
    const custom: CaptionStylePreset = {
      ...clonePreset(state.activeStyle),
      id: `custom-${Date.now()}`,
      name: trimmed,
      category: 'Custom',
      isBuiltIn: false,
    };

    set({
      presets: [...state.presets, custom],
      activePresetId: custom.id,
      activeStyle: clonePreset(custom),
      ioStatus: `Saved "${trimmed}"`,
    });

    if (isTauriRuntime()) {
      try {
        await invoke('save_custom_preset', {
          id: custom.id,
          json: JSON.stringify(custom, null, 2),
        });
      } catch (err) {
        set({ ioStatus: `Save error: ${String(err)}` });
      }
    }
  },

  deleteCustomPreset: async (id) => {
    const state = get();
    const target = state.presets.find((p) => p.id === id);
    if (!target || target.isBuiltIn) return;

    const remaining = state.presets.filter((p) => p.id !== id);
    const nextActive =
      state.activePresetId === id ? remaining[0] ?? BUILTIN_PRESETS[0] : state.activeStyle;

    set({
      presets: remaining,
      activePresetId: nextActive.id,
      activeStyle: clonePreset(nextActive),
      ioStatus: `Deleted "${target.name}"`,
    });

    if (isTauriRuntime()) {
      try {
        await invoke('delete_custom_preset', { id });
      } catch (err) {
        set({ ioStatus: `Delete error: ${String(err)}` });
      }
    }
  },

  importPresetFromDisk: async () => {
    if (!isTauriRuntime()) {
      // Browser-only fallback via hidden file input
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const parsed = normalizePreset(JSON.parse(await file.text()));
          if (!parsed) {
            set({ ioStatus: 'Invalid v2 preset JSON' });
            return;
          }
          set((state) => ({
            presets: [...state.presets.filter((p) => p.id !== parsed.id), parsed],
            activePresetId: parsed.id,
            activeStyle: clonePreset(parsed),
            ioStatus: `Imported "${parsed.name}"`,
          }));
        } catch {
          set({ ioStatus: 'Failed to parse preset JSON' });
        }
      };
      input.click();
      return;
    }

    try {
      const jsonStr = await invoke<string | null>('import_preset_json');
      if (!jsonStr) return;
      const parsed = normalizePreset(JSON.parse(jsonStr));
      if (!parsed) {
        set({ ioStatus: 'Invalid v2 preset JSON schema' });
        return;
      }
      set((state) => ({
        presets: [...state.presets.filter((p) => p.id !== parsed.id), parsed],
        activePresetId: parsed.id,
        activeStyle: clonePreset(parsed),
        ioStatus: `Imported "${parsed.name}"`,
      }));
    } catch (err) {
      set({ ioStatus: `Import failed: ${String(err)}` });
    }
  },

  exportActivePresetToDisk: async () => {
    const active = get().activeStyle;
    const json = JSON.stringify(active, null, 2);

    if (!isTauriRuntime()) {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${active.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      set({ ioStatus: `Exported "${active.name}.json"` });
      return;
    }

    try {
      const savedPath = await invoke<string | null>('export_preset_json', {
        suggestedName: active.id,
        json,
      });
      if (savedPath) {
        set({ ioStatus: `Exported "${active.name}.json"` });
      }
    } catch (err) {
      set({ ioStatus: `Export failed: ${String(err)}` });
    }
  },

  importCustomFontFromDisk: async () => {
    if (!isTauriRuntime()) {
      set({ ioStatus: 'Font import requires desktop app (%APPDATA%)' });
      return;
    }
    try {
      const info = await invoke<CustomFontPayload | null>('import_custom_font');
      if (!info) return;
      fontRegistry.registerCustomFont(info);
      set((state) => ({
        customFonts: [...state.customFonts.filter((f) => f.family !== info.family), info],
        ioStatus: `Loaded font "${info.family}"`,
      }));
    } catch (err) {
      set({ ioStatus: `Font import failed: ${String(err)}` });
    }
  },

  hydrateAppDataAssets: async () => {
    if (!isTauriRuntime()) return;
    try {
      const [presetJsons, fonts] = await Promise.all([
        invoke<string[]>('list_custom_presets'),
        invoke<CustomFontPayload[]>('list_custom_fonts'),
      ]);

      const customPresets: CaptionStylePreset[] = [];
      for (const raw of presetJsons) {
        try {
          const parsed = normalizePreset(JSON.parse(raw));
          if (parsed) customPresets.push(parsed);
        } catch {
          // Ignore malformed user preset files
        }
      }

      for (const font of fonts) {
        fontRegistry.registerCustomFont(font);
      }

      set({
        presets: [...BUILTIN_PRESETS, ...customPresets],
        customFonts: fonts,
      });
    } catch {
      // Non-fatal on fresh install
    }
  },

  hydrateProjectStyle: (activePresetId, styleOverrides) =>
    set((state) => {
      const matched =
        state.presets.find((p) => p.id === activePresetId) ??
        BUILTIN_PRESETS[0];
      const nextStyle = styleOverrides
        ? clonePreset(styleOverrides)
        : clonePreset(matched);
      return {
        activePresetId: matched.id,
        activeStyle: nextStyle,
      };
    }),
}));
