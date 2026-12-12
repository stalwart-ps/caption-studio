import { useEffect, useMemo } from 'react';
import { Download, FileJson, Plus, Search, Type } from 'lucide-react';
import { PresetCard } from '@/components/controls/PresetCard';
import { PRESET_CATEGORIES } from '@/presets/builtinPresets';
import { useStyleStore } from '@/store/useStyleStore';

const CATEGORY_LABELS: Record<string, string> = {
  All: 'All',
  '3D & Pop': '3D',
  'Script & Editorial': 'Script',
  'Metallic & Luxe': 'Metallic',
  'Neon & Cyber': 'Neon',
  'Wireframe & Curved': 'Curved',
  'Depth & Blend': 'Depth',
  'Clean & Minimal': 'Clean',
  Custom: 'Custom',
};

export function LeftPresetDock() {
  const presets = useStyleStore((s) => s.presets);
  const activePresetId = useStyleStore((s) => s.activePresetId);
  const selectedCategory = useStyleStore((s) => s.selectedCategory);
  const searchQuery = useStyleStore((s) => s.searchQuery);
  const selectPreset = useStyleStore((s) => s.selectPreset);
  const setSelectedCategory = useStyleStore((s) => s.setSelectedCategory);
  const setSearchQuery = useStyleStore((s) => s.setSearchQuery);
  const saveCustomPreset = useStyleStore((s) => s.saveCustomPreset);
  const importPresetFromDisk = useStyleStore((s) => s.importPresetFromDisk);
  const exportActivePresetToDisk = useStyleStore((s) => s.exportActivePresetToDisk);
  const importCustomFontFromDisk = useStyleStore((s) => s.importCustomFontFromDisk);
  const hydrateAppDataAssets = useStyleStore((s) => s.hydrateAppDataAssets);
  const ioStatus = useStyleStore((s) => s.ioStatus);
  const clearIoStatus = useStyleStore((s) => s.clearIoStatus);

  useEffect(() => {
    void hydrateAppDataAssets();
  }, [hydrateAppDataAssets]);

  useEffect(() => {
    if (!ioStatus) return;
    const timer = window.setTimeout(clearIoStatus, 2800);
    return () => window.clearTimeout(timer);
  }, [ioStatus, clearIoStatus]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return presets.filter((preset) => {
      const catMatch = selectedCategory === 'All' || preset.category === selectedCategory;
      const queryMatch =
        q.length === 0 ||
        preset.name.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q);
      return catMatch && queryMatch;
    });
  }, [presets, selectedCategory, searchQuery]);

  const handleSaveCurrent = () => {
    const count = presets.filter((p) => !p.isBuiltIn).length + 1;
    saveCustomPreset(`Custom ${count}`);
  };

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-hairline bg-panel">
      {/* Search + Category Pills */}
      <div className="flex flex-col border-b border-hairline">
        <div className="px-2 pt-2 pb-1">
          <div className="flex h-[28px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2 focus-within:border-border-active">
            <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search presets..."
              className="w-full bg-transparent text-[12px] text-text-primary placeholder:text-text-muted outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 px-2 py-1.5">
          {PRESET_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            const shortLabel = CATEGORY_LABELS[category] ?? category.split(' & ')[0];
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={[
                  'shrink-0 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium transition-colors duration-100',
                  active
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-hairline bg-control text-text-secondary hover:border-border-active hover:text-text-primary',
                ].join(' ')}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Preset Grid */}
      <div className="flex-1 overflow-y-auto p-2">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="section-header">Presets</span>
          <span className="tabular-nums-mono text-[11px] text-text-muted">
            {filteredPresets.length}
          </span>
        </div>

        {filteredPresets.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5">
            {filteredPresets.map((preset) => (
              <PresetCard
                key={preset.id}
                preset={preset}
                selected={preset.id === activePresetId}
                onSelect={selectPreset}
              />
            ))}
          </div>
        ) : (
          <div className="flex h-24 items-center justify-center rounded-[4px] border border-hairline bg-canvas text-[11px] text-text-muted">
            No matching presets
          </div>
        )}
      </div>

      {/* Bottom Action Row */}
      {ioStatus && (
        <div className="truncate border-t border-hairline bg-canvas px-2 py-1 text-[10px] font-medium text-accent">
          {ioStatus}
        </div>
      )}
      <div className="grid h-[36px] shrink-0 grid-cols-4 gap-1 border-t border-hairline bg-panel px-2 py-1.5">
        <button
          type="button"
          onClick={handleSaveCurrent}
          title="Save current style to %APPDATA%/CaptionStudio/presets/"
          className="flex items-center justify-center gap-0.5 rounded-[4px] border border-hairline bg-control text-[10px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <Plus className="h-3 w-3" />
          <span>Save</span>
        </button>
        <button
          type="button"
          onClick={() => void importPresetFromDisk()}
          title="Import preset .json"
          className="flex items-center justify-center gap-0.5 rounded-[4px] border border-hairline bg-control text-[10px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <FileJson className="h-3 w-3" />
          <span>In</span>
        </button>
        <button
          type="button"
          onClick={() => void exportActivePresetToDisk()}
          title="Export active preset .json"
          className="flex items-center justify-center gap-0.5 rounded-[4px] border border-hairline bg-control text-[10px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <Download className="h-3 w-3" />
          <span>Out</span>
        </button>
        <button
          type="button"
          onClick={() => void importCustomFontFromDisk()}
          title="Import .ttf / .otf / .woff2 font into %APPDATA%/CaptionStudio/fonts/"
          className="flex items-center justify-center gap-0.5 rounded-[4px] border border-hairline bg-control text-[10px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <Type className="h-3 w-3" />
          <span>Font</span>
        </button>
      </div>
    </aside>
  );
}
