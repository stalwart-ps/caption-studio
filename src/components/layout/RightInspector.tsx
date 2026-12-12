import { useModelStore } from '@/store/useModelStore';
import { useProjectStore } from '@/store/useProjectStore';
import { useStyleStore } from '@/store/useStyleStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import { CollapsibleSection } from '@/components/controls/CollapsibleSection';
import { InspectorRow } from '@/components/controls/InspectorRow';
import { ScrubInput } from '@/components/controls/ScrubInput';
import { VirtualizedTranscript } from '@/components/layout/inspector/VirtualizedTranscript';
import { SUPPORTED_LANGUAGES } from '@/data/languages';
import { BUNDLED_FONTS } from '@/engine/FontRegistry';

interface RightInspectorProps {
  onSeek: (time: number) => void;
}

const TABS: Array<{ id: 'style' | 'motion' | 'transcript' | 'translate'; label: string }> = [
  { id: 'style', label: 'Style' },
  { id: 'motion', label: '3D & Motion' },
  { id: 'transcript', label: 'Transcript' },
  { id: 'translate', label: 'Translate' },
];

const SELECT_CLASS =
  'h-[26px] w-full rounded-[4px] border border-hairline bg-control px-2 text-[12px] font-medium text-text-primary outline-none transition-colors duration-100 hover:border-border-active focus:border-accent';

export function RightInspector({ onSeek }: RightInspectorProps) {
  const activeTab = useProjectStore((s) => s.activeTab);
  const setActiveTab = useProjectStore((s) => s.setActiveTab);

  const style = useStyleStore((s) => s.activeStyle);
  const updateStyle = useStyleStore((s) => s.updateStyle);
  const customFonts = useStyleStore((s) => s.customFonts);

  const fontFamilies = [
    ...BUNDLED_FONTS.map((f) => f.family),
    ...customFonts.map((f) => f.family),
  ];

  const sourceLanguage = useTranscriptStore((s) => s.sourceLanguage);
  const targetLanguage = useTranscriptStore((s) => s.targetLanguage);
  const bilingualEnabled = useTranscriptStore((s) => s.bilingualEnabled);
  const translatedWords = useTranscriptStore((s) => s.translatedWords);
  const segments = useTranscriptStore((s) => s.segments);
  const setSourceLanguage = useTranscriptStore((s) => s.setSourceLanguage);
  const setTargetLanguage = useTranscriptStore((s) => s.setTargetLanguage);
  const toggleBilingual = useTranscriptStore((s) => s.toggleBilingual);

  const activeJob = useModelStore((s) => s.activeJob);
  const modelError = useModelStore((s) => s.lastError);
  const modelMessage = useModelStore((s) => s.lastMessage);
  const translateTranscript = useModelStore((s) => s.translateTranscript);
  const cancelWorker = useModelStore((s) => s.cancelWorker);
  const isTranslating = activeJob?.jobType === 'translate';

  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-l border-hairline bg-panel">
      {/* 4 Segmented Tabs */}
      <div className="grid h-[32px] shrink-0 grid-cols-4 border-b border-hairline bg-panel">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={[
                'relative flex h-full items-center justify-center whitespace-nowrap px-1 text-[11px] font-medium transition-colors duration-100',
                active
                  ? 'text-text-primary'
                  : 'text-text-secondary hover:text-text-primary',
              ].join(' ')}
            >
              <span>{tab.label}</span>
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'style' && (
          <>
            <CollapsibleSection title="Typography">
              <InspectorRow label="Font">
                <select
                  value={style.typography.primary.fontFamily}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.typography.primary.fontFamily = e.target.value;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  {fontFamilies.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </InspectorRow>

              <InspectorRow label="Accent Script">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.typography.accentKeyword.enabled = !d.typography.accentKeyword.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-between rounded-[4px] border px-2 text-[11px] font-medium transition-colors duration-100',
                    style.typography.accentKeyword.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  <span>{style.typography.accentKeyword.enabled ? 'Enabled' : 'Off'}</span>
                  <span className="truncate pl-2">{style.typography.accentKeyword.fontFamily}</span>
                </button>
              </InspectorRow>

              <InspectorRow label="Size">
                <ScrubInput
                  value={style.typography.primary.fontSize}
                  defaultValue={64}
                  min={18}
                  max={180}
                  step={1}
                  unit="px"
                  ariaLabel="Font size"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.typography.primary.fontSize = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Weight">
                <ScrubInput
                  value={style.typography.primary.fontWeight}
                  defaultValue={800}
                  min={300}
                  max={900}
                  step={100}
                  ariaLabel="Font weight"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.typography.primary.fontWeight = Math.round(val / 100) * 100;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Spacing">
                <ScrubInput
                  value={style.typography.primary.letterSpacing}
                  defaultValue={-0.02}
                  min={-0.1}
                  max={0.4}
                  step={0.01}
                  precision={2}
                  unit="em"
                  ariaLabel="Letter spacing"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.typography.primary.letterSpacing = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Word Spacing">
                <ScrubInput
                  value={style.typography.primary.wordSpacing ?? 1.0}
                  defaultValue={1.0}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  precision={2}
                  unit="×"
                  ariaLabel="Word spacing"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.typography.primary.wordSpacing = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Casing">
                <select
                  value={style.typography.primary.casing}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.typography.primary.casing = e.target.value as typeof d.typography.primary.casing;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="UPPERCASE">UPPERCASE</option>
                  <option value="Title Case">Title Case</option>
                  <option value="lowercase">lowercase</option>
                  <option value="as-spoken">As Spoken</option>
                </select>
              </InspectorRow>
            </CollapsibleSection>

            <CollapsibleSection title="Surface & Fill">
              <InspectorRow label="Fill Mode">
                <select
                  value={style.surface.fillType}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.surface.fillType = e.target.value as typeof d.surface.fillType;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="solid">Solid</option>
                  <option value="linear-gradient">Linear Gradient</option>
                  <option value="metallic-chrome">Metallic Chrome</option>
                  <option value="hollow-wireframe">Hollow Wireframe</option>
                </select>
              </InspectorRow>

              <InspectorRow label="Primary Color">
                <div className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2">
                  <input
                    type="color"
                    value={style.surface.colors[0] ?? '#F3F4F6'}
                    onChange={(e) =>
                      updateStyle((d) => {
                        d.surface.colors[0] = e.target.value;
                        return d;
                      })
                    }
                    className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="tabular-nums-mono text-[11px] text-text-primary">
                    {(style.surface.colors[0] ?? '#F3F4F6').toUpperCase()}
                  </span>
                </div>
              </InspectorRow>

              <InspectorRow label="Stroke">
                <ScrubInput
                  value={style.surface.stroke.width}
                  defaultValue={0}
                  min={0}
                  max={16}
                  step={0.5}
                  precision={1}
                  unit="px"
                  ariaLabel="Stroke width"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.surface.stroke.width = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Shadow Blur">
                <ScrubInput
                  value={style.surface.shadow.blur}
                  defaultValue={10}
                  min={0}
                  max={40}
                  step={1}
                  unit="px"
                  ariaLabel="Shadow blur"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.surface.shadow.blur = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Glow">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.surface.glow.enabled = !d.surface.glow.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-between rounded-[4px] border px-2 text-[11px] font-medium transition-colors duration-100',
                    style.surface.glow.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  <span>{style.surface.glow.enabled ? 'Enabled' : 'Off'}</span>
                  <span className="tabular-nums-mono">{style.surface.glow.blur}px</span>
                </button>
              </InspectorRow>

              <InspectorRow label="Gloss Sweep">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.surface.glossSweep.enabled = !d.surface.glossSweep.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                    style.surface.glossSweep.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  {style.surface.glossSweep.enabled ? 'Active' : 'Off'}
                </button>
              </InspectorRow>

              <InspectorRow label="RGB Glitch">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.surface.glitchRGB.enabled = !d.surface.glitchRGB.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-between rounded-[4px] border px-2 text-[11px] font-medium transition-colors duration-100',
                    style.surface.glitchRGB.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  <span>{style.surface.glitchRGB.enabled ? 'Enabled' : 'Off'}</span>
                  <span className="tabular-nums-mono">{style.surface.glitchRGB.offsetPx}px</span>
                </button>
              </InspectorRow>

              <InspectorRow label="Blend Mode">
                <select
                  value={style.surface.blendMode}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.surface.blendMode = e.target.value as typeof d.surface.blendMode;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="normal">Normal</option>
                  <option value="difference">Difference</option>
                  <option value="screen">Screen</option>
                  <option value="overlay">Overlay</option>
                </select>
              </InspectorRow>
            </CollapsibleSection>

            <CollapsibleSection title="Active Word">
              <InspectorRow label="Highlight">
                <select
                  value={style.activeWord.highlightMode}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.activeWord.highlightMode = e.target.value as typeof d.activeWord.highlightMode;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="none">None</option>
                  <option value="color-flip">Color Flip</option>
                  <option value="scale-pop">Scale Pop</option>
                  <option value="accent-font-swap">Accent Font</option>
                  <option value="glow-pulse">Glow Pulse</option>
                </select>
              </InspectorRow>

              <InspectorRow label="Active Color">
                <div className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2">
                  <input
                    type="color"
                    value={style.activeWord.fillColor}
                    onChange={(e) =>
                      updateStyle((d) => {
                        d.activeWord.fillColor = e.target.value;
                        return d;
                      })
                    }
                    className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="tabular-nums-mono text-[11px] text-text-primary">
                    {style.activeWord.fillColor.toUpperCase()}
                  </span>
                </div>
              </InspectorRow>

              <InspectorRow label="Active Scale">
                <ScrubInput
                  value={style.activeWord.scale}
                  defaultValue={1.08}
                  min={0.8}
                  max={1.6}
                  step={0.02}
                  precision={2}
                  unit="×"
                  ariaLabel="Active word scale"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.activeWord.scale = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Highlight Pill">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.activeWord.pill.enabled = !d.activeWord.pill.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                    style.activeWord.pill.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  {style.activeWord.pill.enabled ? 'Pill Enabled' : 'Pill Off'}
                </button>
              </InspectorRow>
            </CollapsibleSection>
          </>
        )}

        {activeTab === 'motion' && (
          <>
            <CollapsibleSection title="Position & Layout">
              <InspectorRow label="Layout Mode">
                <select
                  value={style.layout.mode}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.layout.mode = e.target.value as typeof d.layout.mode;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="single-word">Single Word</option>
                  <option value="phrase-flow">Phrase Flow</option>
                  <option value="stacked-trio">Stacked Trio</option>
                  <option value="pyramid">Pyramid</option>
                  <option value="side-justified">Side Justified</option>
                </select>
              </InspectorRow>
              <InspectorRow label="Position X">
                <ScrubInput
                  value={style.layout.position.x}
                  defaultValue={0}
                  min={-0.45}
                  max={0.45}
                  step={0.01}
                  precision={2}
                  ariaLabel="Position X"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.position.x = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Position Y">
                <ScrubInput
                  value={style.layout.position.y}
                  defaultValue={0.24}
                  min={-0.45}
                  max={0.45}
                  step={0.01}
                  precision={2}
                  ariaLabel="Position Y"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.position.y = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Curve Arc">
                <ScrubInput
                  value={style.layout.curveArcDeg}
                  defaultValue={0}
                  min={-180}
                  max={180}
                  step={1}
                  unit="°"
                  ariaLabel="Curve arc degrees"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.curveArcDeg = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>
            </CollapsibleSection>

            <CollapsibleSection title="3D Extrusion">
              <InspectorRow label="Extrude 3D">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.surface.extrusion3D.enabled = !d.surface.extrusion3D.enabled;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                    style.surface.extrusion3D.enabled
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  {style.surface.extrusion3D.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </InspectorRow>

              <InspectorRow label="Depth">
                <ScrubInput
                  value={style.surface.extrusion3D.depth}
                  defaultValue={10}
                  min={0}
                  max={48}
                  step={1}
                  unit="px"
                  ariaLabel="Extrusion depth"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.surface.extrusion3D.depth = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Bevel">
                <ScrubInput
                  value={style.surface.extrusion3D.bevelSize}
                  defaultValue={1.5}
                  min={0}
                  max={6}
                  step={0.1}
                  precision={1}
                  unit="px"
                  ariaLabel="Bevel size"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.surface.extrusion3D.bevelSize = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>
            </CollapsibleSection>

            <CollapsibleSection title="Perspective 3D">
              <InspectorRow label="Rotate X">
                <ScrubInput
                  value={style.layout.perspective3D.rotateX}
                  defaultValue={0}
                  min={-60}
                  max={60}
                  step={1}
                  unit="°"
                  ariaLabel="Rotate X"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.perspective3D.enabled = true;
                      d.layout.perspective3D.rotateX = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Rotate Y">
                <ScrubInput
                  value={style.layout.perspective3D.rotateY}
                  defaultValue={0}
                  min={-60}
                  max={60}
                  step={1}
                  unit="°"
                  ariaLabel="Rotate Y"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.perspective3D.enabled = true;
                      d.layout.perspective3D.rotateY = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Rotate Z">
                <ScrubInput
                  value={style.layout.perspective3D.rotateZ}
                  defaultValue={0}
                  min={-45}
                  max={45}
                  step={1}
                  unit="°"
                  ariaLabel="Rotate Z"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.layout.perspective3D.enabled = true;
                      d.layout.perspective3D.rotateZ = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>
            </CollapsibleSection>

            <CollapsibleSection title="Animation">
              <InspectorRow label="Entrance">
                <select
                  value={style.animation.entrance}
                  onChange={(e) =>
                    updateStyle((d) => {
                      d.animation.entrance = e.target.value as typeof d.animation.entrance;
                      return d;
                    })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="none">None</option>
                  <option value="spring-pop">Spring Pop</option>
                  <option value="blur-rise">Blur Rise</option>
                  <option value="slide-up">Slide Up</option>
                  <option value="cross-dissolve">Cross Dissolve</option>
                  <option value="chisel-up">Chisel Up</option>
                </select>
              </InspectorRow>

              <InspectorRow label="Duration">
                <ScrubInput
                  value={style.animation.durationMs}
                  defaultValue={180}
                  min={60}
                  max={800}
                  step={10}
                  unit="ms"
                  ariaLabel="Animation duration"
                  onChange={(val) =>
                    updateStyle((d) => {
                      d.animation.durationMs = val;
                      return d;
                    })
                  }
                />
              </InspectorRow>

              <InspectorRow label="Sparkles">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.animation.sparkleParticles = !d.animation.sparkleParticles;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                    style.animation.sparkleParticles
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  {style.animation.sparkleParticles ? 'Glints Active' : 'Off'}
                </button>
              </InspectorRow>

              <InspectorRow label="Behind Subject">
                <button
                  type="button"
                  onClick={() =>
                    updateStyle((d) => {
                      d.compositing.behindSubject = !d.compositing.behindSubject;
                      return d;
                    })
                  }
                  className={[
                    'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                    style.compositing.behindSubject
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                  ].join(' ')}
                >
                  {style.compositing.behindSubject ? 'ON (MODNet)' : 'Off'}
                </button>
              </InspectorRow>
            </CollapsibleSection>
          </>
        )}

        {activeTab === 'transcript' && <VirtualizedTranscript onSeek={onSeek} />}

        {activeTab === 'translate' && (
          <CollapsibleSection title="Offline NLLB-200 Translation (Optional)">
            <p className="pb-1 text-[11px] leading-snug text-text-muted">
              Optional. Captions work without installing NLLB-200.
            </p>
            <InspectorRow label="Source">
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                className={SELECT_CLASS}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </InspectorRow>

            <InspectorRow label="Target">
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className={SELECT_CLASS}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </InspectorRow>

            <InspectorRow label="Bilingual">
              <button
                type="button"
                onClick={toggleBilingual}
                className={[
                  'flex h-[26px] w-full items-center justify-center rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                  bilingualEnabled
                    ? 'border-accent/60 bg-accent/15 text-accent'
                    : 'border-hairline bg-control text-text-secondary hover:border-border-active',
                ].join(' ')}
              >
                {bilingualEnabled ? 'Dual-Line Active' : 'Single Line'}
              </button>
            </InspectorRow>

            <div className="space-y-2 pt-2">
              {isTranslating ? (
                <div className="space-y-1.5 rounded-[4px] border border-hairline bg-canvas p-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-text-secondary">{activeJob.message}</span>
                    <span className="tabular-nums-mono ml-2 text-accent">
                      {activeJob.progress}%
                    </span>
                  </div>
                  <div className="h-[4px] w-full overflow-hidden rounded-[2px] bg-control">
                    <div
                      className="h-full bg-accent transition-[width] duration-100"
                      style={{ width: `${activeJob.progress}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void cancelWorker()}
                    className="flex h-[24px] w-full items-center justify-center rounded-[4px] border border-status-danger/50 bg-status-danger/10 text-[11px] font-medium text-status-danger transition-colors duration-100 hover:bg-status-danger/20"
                  >
                    Cancel Translation
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(activeJob)}
                  onClick={() => void translateTranscript()}
                  className="flex h-[28px] w-full items-center justify-center rounded-[4px] bg-accent text-[12px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Translate Offline
                </button>
              )}

              {(modelError || (translatedWords.length > 0 && !isTranslating)) && (
                <div
                  className={[
                    'rounded-[4px] border px-2 py-1.5 text-[11px]',
                    modelError
                      ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
                      : 'border-hairline bg-canvas text-text-secondary',
                  ].join(' ')}
                >
                  {modelError ??
                    `${modelMessage ?? 'Translated'} (${translatedWords.length} aligned words)`}
                </div>
              )}

              {segments.some((seg) => seg.translatedText) && (
                <div className="max-h-[220px] space-y-1.5 overflow-y-auto rounded-[4px] border border-hairline bg-canvas p-2">
                  {segments
                    .filter((seg) => seg.translatedText)
                    .map((seg) => (
                      <div key={seg.id} className="border-b border-hairline pb-1.5 last:border-b-0 last:pb-0">
                        <div className="text-[11px] text-text-secondary">{seg.text}</div>
                        <div className="mt-0.5 text-[11px] font-medium text-text-primary">
                          {seg.translatedText}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </CollapsibleSection>
        )}
      </div>
    </aside>
  );
}
