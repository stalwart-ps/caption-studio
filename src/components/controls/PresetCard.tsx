import type { CaptionStylePreset } from '@/types/preset';

interface PresetCardProps {
  preset: CaptionStylePreset;
  selected: boolean;
  onSelect: (id: string) => void;
}

export function PresetCard({ preset, selected, onSelect }: PresetCardProps) {
  const primaryColor = preset.surface.colors[0] ?? '#F3F4F6';
  const fillType = preset.surface.fillType;
  const isWireframe = fillType === 'hollow-wireframe';
  const isGradient = fillType === 'linear-gradient' || fillType === 'metallic-chrome';
  const hasGlow = preset.surface.glow.enabled;
  const hasExtrusion = preset.surface.extrusion3D.enabled;
  const hasGlitch = preset.surface.glitchRGB.enabled;
  const hasPill = preset.activeWord.pill.enabled;
  const isBehind = preset.compositing.behindSubject;
  const isDifference = preset.surface.blendMode === 'difference';
  const isStacked =
    preset.layout.mode === 'stacked-trio' || preset.layout.mode === 'pyramid';

  const shadowParts: string[] = [];
  if (hasExtrusion) {
    const sc = preset.surface.extrusion3D.sideColor || '#1E2128';
    shadowParts.push(`1px 1px 0 ${sc}`, `2px 2px 0 ${sc}`, `3px 3px 0 ${sc}`);
  }
  if (hasGlitch) {
    shadowParts.push('-1.5px 0 0 rgba(255,40,80,0.9)', '1.5px 0 0 rgba(0,220,255,0.9)');
  }
  if (hasGlow) {
    shadowParts.push(`0 0 8px ${preset.surface.glow.color}`);
  }

  const transforms: string[] = [];
  if (preset.layout.curveArcDeg !== 0) {
    const tilt = preset.layout.curveArcDeg > 0 ? 12 : -12;
    transforms.push(`perspective(120px) rotateX(${tilt}deg)`);
  } else if (preset.layout.perspective3D.enabled) {
    const rx = Math.max(-18, Math.min(18, preset.layout.perspective3D.rotateX));
    const ry = Math.max(-18, Math.min(18, preset.layout.perspective3D.rotateY));
    transforms.push(`perspective(140px) rotateX(${rx}deg) rotateY(${ry}deg)`);
  }

  const textStyle: React.CSSProperties = {
    fontFamily: preset.typography.primary.fontFamily,
    fontWeight: preset.typography.primary.fontWeight,
    fontStyle: preset.typography.primary.italic ? 'italic' : 'normal',
    letterSpacing: `${preset.typography.primary.letterSpacing}em`,
    color: isWireframe ? 'transparent' : primaryColor,
    WebkitTextStroke: isWireframe
      ? `1px ${preset.surface.stroke.color || primaryColor}`
      : preset.surface.stroke.width > 0
        ? `${Math.min(1.4, preset.surface.stroke.width * 0.32)}px ${preset.surface.stroke.color}`
        : undefined,
    textShadow: shadowParts.length > 0 ? shadowParts.join(', ') : undefined,
    backgroundImage:
      isGradient && preset.surface.colors.length > 1
        ? `linear-gradient(${preset.surface.gradientAngleDeg}deg, ${preset.surface.colors.join(', ')})`
        : undefined,
    WebkitBackgroundClip: isGradient && preset.surface.colors.length > 1 ? 'text' : undefined,
    WebkitTextFillColor: isGradient && preset.surface.colors.length > 1 ? 'transparent' : undefined,
    transform: transforms.length > 0 ? transforms.join(' ') : undefined,
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(preset.id)}
      className={[
        'group flex flex-col overflow-hidden rounded-[6px] text-left transition-colors duration-100',
        selected
          ? 'border-[1.5px] border-accent'
          : 'border border-hairline hover:border-[rgba(255,255,255,0.18)]',
      ].join(' ')}
    >
      <div
        className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden px-2"
        style={{
          backgroundColor: isDifference ? '#E5E7EB' : '#090A0D',
        }}
      >
        {isBehind && (
          <span className="tabular-nums-mono absolute right-1 top-1 rounded-[2px] border border-hairline bg-[#121418] px-1 text-[8px] uppercase text-text-secondary">
            Depth
          </span>
        )}
        <span
          className="select-none text-center text-[13px] leading-[1.05] tracking-tight"
          style={{
            ...textStyle,
            mixBlendMode: isDifference ? 'difference' : 'normal',
          }}
        >
          {hasPill ? (
            <>
              <span>BE </span>
              <span
                className="rounded-[3px] px-1 py-0.5 text-[#0B0C0E]"
                style={{
                  backgroundColor: preset.activeWord.pill.color,
                  WebkitTextFillColor: '#0B0C0E',
                }}
              >
                BOLD
              </span>
            </>
          ) : preset.typography.accentKeyword.enabled ? (
            <>
              <span>Make it </span>
              <span
                style={{
                  fontFamily: preset.typography.accentKeyword.fontFamily,
                  fontStyle: 'italic',
                  color: preset.activeWord.fillColor || '#F59E0B',
                  WebkitTextFillColor: preset.activeWord.fillColor || '#F59E0B',
                }}
              >
                pop
              </span>
            </>
          ) : isStacked ? (
            <span className="flex flex-col items-center leading-[0.95] text-[10px]">
              <span>BOLD</span>
              <span style={{ color: preset.activeWord.fillColor }}>STYLE</span>
              <span>STACK</span>
            </span>
          ) : preset.layout.mode === 'single-word' ? (
            'HERO'
          ) : (
            'CAPTION'
          )}
        </span>
      </div>
      <div
        className="flex h-[22px] items-center justify-between border-t border-hairline px-2"
        style={{
          backgroundColor: selected ? 'rgba(245, 158, 11, 0.08)' : '#121418',
        }}
      >
        <span className="truncate text-[11px] font-medium text-text-primary">
          {preset.name}
        </span>
      </div>
    </button>
  );
}
