import type { CaptionStylePreset, StyleCategory } from '@/types/preset';

export const PRESET_CATEGORIES: Array<'All' | StyleCategory> = [
  'All',
  '3D & Pop',
  'Script & Editorial',
  'Metallic & Luxe',
  'Neon & Cyber',
  'Wireframe & Curved',
  'Depth & Blend',
  'Clean & Minimal',
  'Custom',
];

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

function p(
  id: string,
  name: string,
  category: StyleCategory,
  spec: DeepPartial<Omit<CaptionStylePreset, 'schemaVersion' | 'id' | 'name' | 'category' | 'isBuiltIn'>> = {},
): CaptionStylePreset {
  return {
    schemaVersion: 2,
    id,
    name,
    category,
    isBuiltIn: true,
    layout: {
      mode: spec.layout?.mode ?? 'phrase-flow',
      maxWordsPerGroup: spec.layout?.maxWordsPerGroup ?? 4,
      maxLines: spec.layout?.maxLines ?? 2,
      alignment: spec.layout?.alignment ?? 'center',
      position: {
        x: spec.layout?.position?.x ?? 0,
        y: spec.layout?.position?.y ?? 0.24,
      },
      lineHeight: spec.layout?.lineHeight ?? 1.12,
      curveArcDeg: spec.layout?.curveArcDeg ?? 0,
      perspective3D: {
        enabled: spec.layout?.perspective3D?.enabled ?? false,
        fov: spec.layout?.perspective3D?.fov ?? 45,
        rotateX: spec.layout?.perspective3D?.rotateX ?? 0,
        rotateY: spec.layout?.perspective3D?.rotateY ?? 0,
        rotateZ: spec.layout?.perspective3D?.rotateZ ?? 0,
      },
    },
    typography: {
      primary: {
        fontFamily: spec.typography?.primary?.fontFamily ?? 'Inter',
        fontWeight: spec.typography?.primary?.fontWeight ?? 800,
        fontSize: spec.typography?.primary?.fontSize ?? 64,
        casing: spec.typography?.primary?.casing ?? 'UPPERCASE',
        letterSpacing: spec.typography?.primary?.letterSpacing ?? -0.02,
        wordSpacing: spec.typography?.primary?.wordSpacing ?? 1.0,
        italic: spec.typography?.primary?.italic ?? false,
        stripPunctuation: spec.typography?.primary?.stripPunctuation ?? true,
      },
      accentKeyword: {
        enabled: spec.typography?.accentKeyword?.enabled ?? false,
        trigger: spec.typography?.accentKeyword?.trigger ?? 'longest-word',
        nthInterval: spec.typography?.accentKeyword?.nthInterval,
        fontFamily: spec.typography?.accentKeyword?.fontFamily ?? 'Caveat',
        fontSizeScale: spec.typography?.accentKeyword?.fontSizeScale ?? 1.35,
        casing: spec.typography?.accentKeyword?.casing ?? 'lowercase',
        offsetY: spec.typography?.accentKeyword?.offsetY ?? 10,
        rotateDeg: spec.typography?.accentKeyword?.rotateDeg ?? -4,
      },
    },
    surface: {
      fillType: spec.surface?.fillType ?? 'solid',
      colors: (spec.surface?.colors as string[] | undefined) ?? ['#F3F4F6'],
      gradientAngleDeg: spec.surface?.gradientAngleDeg ?? 180,
      glossSweep: {
        enabled: spec.surface?.glossSweep?.enabled ?? false,
        speed: spec.surface?.glossSweep?.speed ?? 1,
        intensity: spec.surface?.glossSweep?.intensity ?? 0.5,
      },
      stroke: {
        width: spec.surface?.stroke?.width ?? 0,
        color: spec.surface?.stroke?.color ?? '#000000',
        secondaryWidth: spec.surface?.stroke?.secondaryWidth,
        secondaryColor: spec.surface?.stroke?.secondaryColor,
      },
      extrusion3D: {
        enabled: spec.surface?.extrusion3D?.enabled ?? false,
        depth: spec.surface?.extrusion3D?.depth ?? 12,
        bevelSize: spec.surface?.extrusion3D?.bevelSize ?? 1.6,
        sideColor: spec.surface?.extrusion3D?.sideColor ?? '#1E2128',
        lightAngleDeg: spec.surface?.extrusion3D?.lightAngleDeg ?? 45,
      },
      shadow: {
        blur: spec.surface?.shadow?.blur ?? 10,
        offsetX: spec.surface?.shadow?.offsetX ?? 0,
        offsetY: spec.surface?.shadow?.offsetY ?? 4,
        color: spec.surface?.shadow?.color ?? 'rgba(0,0,0,0.68)',
      },
      glow: {
        enabled: spec.surface?.glow?.enabled ?? false,
        blur: spec.surface?.glow?.blur ?? 16,
        color: spec.surface?.glow?.color ?? '#F59E0B',
        flicker: spec.surface?.glow?.flicker ?? false,
      },
      glitchRGB: {
        enabled: spec.surface?.glitchRGB?.enabled ?? false,
        offsetPx: spec.surface?.glitchRGB?.offsetPx ?? 3,
      },
      blendMode: spec.surface?.blendMode ?? 'normal',
    },
    activeWord: {
      highlightMode: spec.activeWord?.highlightMode ?? 'color-flip',
      fillColor: spec.activeWord?.fillColor ?? '#F59E0B',
      strokeColor: spec.activeWord?.strokeColor,
      scale: spec.activeWord?.scale ?? 1.08,
      pill: {
        enabled: spec.activeWord?.pill?.enabled ?? false,
        slidingSweep: spec.activeWord?.pill?.slidingSweep ?? false,
        color: spec.activeWord?.pill?.color ?? '#F59E0B',
        paddingX: spec.activeWord?.pill?.paddingX ?? 12,
        paddingY: spec.activeWord?.pill?.paddingY ?? 4,
        borderRadius: spec.activeWord?.pill?.borderRadius ?? 4,
      },
    },
    compositing: {
      behindSubject: spec.compositing?.behindSubject ?? false,
    },
    animation: {
      entrance: spec.animation?.entrance ?? 'spring-pop',
      durationMs: spec.animation?.durationMs ?? 190,
      sparkleParticles: spec.animation?.sparkleParticles ?? false,
    },
  };
}

/**
 * Complete 59-template library covering all 8 archetypes from spec.md Section 5.
 * Mapped across the 7 built-in StyleCategory tabs:
 *   1. Mixed-Font & Script-Accent Stacks (9)
 *   2. Trio & Architectural Stacks (10)
 *   3. 3D Extruded & Volumetric Pop (8)
 *   4. Metallic, Liquid Gold & Gloss Sweeps (7)
 *   5. Neon Glow, Glitch & Cyber (9)
 *   6. Hollow Wireframe, X-Ray & Curved Paths (6)
 *   7. Depth-Masked & Blend-Mode Overlays (4)
 *   8. Clean Editorial, Apple & Pill Sweeps (6)
 * Total: 59 built-in presets.
 */
export const BUILTIN_PRESETS: CaptionStylePreset[] = [
  // ── Archetype 1: Mixed-Font & Script-Accent Stacks (9) ─────────────────
  p('script-accent-stack', 'Script Accent', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, lineHeight: 1.0 },
    typography: {
      primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 68, letterSpacing: 0.03 },
      accentKeyword: { enabled: true, trigger: 'longest-word', fontFamily: 'Caveat', fontSizeScale: 1.42, casing: 'lowercase', offsetY: 12, rotateDeg: -5 },
    },
    activeWord: { highlightMode: 'accent-font-swap', fillColor: '#F59E0B', scale: 1.08 },
    animation: { entrance: 'blur-rise', durationMs: 240 },
  }),
  p('swash-script-pair', 'Swash Script Pair', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, lineHeight: 1.06 },
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 58, casing: 'UPPERCASE', letterSpacing: -0.01 },
      accentKeyword: { enabled: true, trigger: 'active-word', fontFamily: 'Alex Brush', fontSizeScale: 1.5, casing: 'Title Case', offsetY: 14, rotateDeg: -3 },
    },
    surface: { colors: ['#F8FAFC'], stroke: { width: 1.5, color: '#0B0C0E' }, shadow: { blur: 12, offsetY: 4, color: 'rgba(0,0,0,0.8)' } },
    activeWord: { highlightMode: 'accent-font-swap', fillColor: '#FDE68A', scale: 1.06 },
    animation: { entrance: 'slide-up', durationMs: 220 },
  }),
  p('trio-cursive-stack', 'Trio Cursive Stack', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center-stagger', lineHeight: 0.96 },
    typography: {
      primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 66, letterSpacing: 0.01 },
      accentKeyword: { enabled: true, trigger: 'every-nth', nthInterval: 2, fontFamily: 'Pacifico', fontSizeScale: 1.28, casing: 'lowercase', offsetY: 10, rotateDeg: -4 },
    },
    surface: { colors: ['#FFFFFF'], shadow: { blur: 14, offsetY: 5, color: 'rgba(0,0,0,0.75)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F59E0B', scale: 1.1 },
    animation: { entrance: 'blur-rise', durationMs: 250 },
  }),
  p('crimson-script-overlap', 'Crimson Script', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, lineHeight: 1.08 },
    typography: {
      primary: { fontFamily: 'Cinzel', fontWeight: 700, fontSize: 58, letterSpacing: 0.05 },
      accentKeyword: { enabled: true, trigger: 'active-word', fontFamily: 'Great Vibes', fontSizeScale: 1.48, casing: 'Title Case', offsetY: 14, rotateDeg: -4 },
    },
    surface: { colors: ['#FFFFFF'], stroke: { width: 1.5, color: '#111111' }, glow: { enabled: true, blur: 14, color: '#DC2626' }, shadow: { blur: 14, offsetY: 5, color: 'rgba(0,0,0,0.85)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', scale: 1.1 },
    animation: { entrance: 'slide-up', durationMs: 210 },
  }),
  p('mixed-type-reveal', 'Mixed Type Reveal', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2, lineHeight: 1.1 },
    typography: {
      primary: { fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 56, casing: 'as-spoken', letterSpacing: -0.02 },
      accentKeyword: { enabled: true, trigger: 'longest-word', fontFamily: 'Playfair Display', fontSizeScale: 1.32, casing: 'Title Case', offsetY: 4, rotateDeg: 0 },
    },
    surface: { colors: ['#F3F4F6'], shadow: { blur: 12, offsetY: 3, color: 'rgba(0,0,0,0.72)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FBBF24', scale: 1.06 },
    animation: { entrance: 'cross-dissolve', durationMs: 220 },
  }),
  p('editorial-swash-depth', 'Editorial Swash', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, lineHeight: 0.98, perspective3D: { enabled: true, fov: 45, rotateX: 6, rotateY: -4, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 60, casing: 'Title Case', italic: true, letterSpacing: -0.01 },
      accentKeyword: { enabled: true, trigger: 'numbers-and-caps', fontFamily: 'Great Vibes', fontSizeScale: 1.44, casing: 'Title Case', offsetY: 12, rotateDeg: -5 },
    },
    surface: { colors: ['#FFFDF5'], shadow: { blur: 18, offsetY: 6, color: 'rgba(0,0,0,0.82)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EAB308', scale: 1.06 },
    animation: { entrance: 'blur-rise', durationMs: 260 },
  }),
  p('amber-neon-script', 'Amber Neon Script', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, lineHeight: 1.08 },
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 60, letterSpacing: 0.01 },
      accentKeyword: { enabled: true, trigger: 'active-word', fontFamily: 'Caveat', fontSizeScale: 1.45, casing: 'lowercase', offsetY: 12, rotateDeg: -5 },
    },
    surface: { colors: ['#FFFBEB'], glow: { enabled: true, blur: 20, color: '#F59E0B', flicker: true }, shadow: { blur: 10, offsetY: 3, color: 'rgba(0,0,0,0.65)' } },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#FBBF24', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 180 },
  }),
  p('cyan-script-parallax', 'Cyan Script', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, perspective3D: { enabled: true, fov: 46, rotateX: 0, rotateY: 8, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 66, letterSpacing: 0.03 },
      accentKeyword: { enabled: true, trigger: 'longest-word', fontFamily: 'Alex Brush', fontSizeScale: 1.48, casing: 'Title Case', offsetY: 14, rotateDeg: -6 },
    },
    surface: { colors: ['#ECFEFF'], glow: { enabled: true, blur: 18, color: '#06B6D4' }, shadow: { blur: 12, offsetY: 4, color: 'rgba(0,0,0,0.75)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#22D3EE', scale: 1.1 },
    animation: { entrance: 'slide-up', durationMs: 210 },
  }),
  p('cinematic-gold-script', 'Cinematic Gold Script', 'Script & Editorial', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, lineHeight: 1.06 },
    typography: {
      primary: { fontFamily: 'Cinzel', fontWeight: 800, fontSize: 62, letterSpacing: 0.05 },
      accentKeyword: { enabled: true, trigger: 'longest-word', fontFamily: 'Great Vibes', fontSizeScale: 1.46, casing: 'Title Case', offsetY: 14, rotateDeg: -3 },
    },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFF6D6', '#D4AF37', '#8A5A00'],
      gradientAngleDeg: 135,
      glossSweep: { enabled: true, speed: 1.1, intensity: 0.8 },
      stroke: { width: 1.2, color: '#2B1F06' },
      glow: { enabled: true, blur: 14, color: '#D4AF37' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFF6D6', scale: 1.06 },
    animation: { entrance: 'cross-dissolve', durationMs: 260, sparkleParticles: true },
  }),

  // ── Archetype 2: Trio & Architectural Stacks (10) ──────────────────────
  p('staggered-hero-trio', 'Hero Trio Stack', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center-stagger', lineHeight: 0.96 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, letterSpacing: -0.03 } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F59E0B', scale: 1.08 },
    animation: { entrance: 'blur-rise', durationMs: 260 },
  }),
  p('trio-case-stack', 'Trio Case Stack', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', lineHeight: 0.98 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 800, fontSize: 62, casing: 'Title Case', letterSpacing: -0.03 } },
    surface: { colors: ['#F3F4F6'], shadow: { blur: 12, offsetY: 4, color: 'rgba(0,0,0,0.75)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FDE047', scale: 1.06 },
    animation: { entrance: 'slide-up', durationMs: 220 },
  }),
  p('apple-crimson-trio', 'Apple Crimson Trio', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', lineHeight: 1.0 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 700, fontSize: 60, casing: 'as-spoken', letterSpacing: -0.03 } },
    surface: { colors: ['#FFFFFF'], shadow: { blur: 14, offsetY: 4, color: 'rgba(0,0,0,0.62)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', scale: 1.04 },
    animation: { entrance: 'cross-dissolve', durationMs: 200 },
  }),
  p('cinematic-gold-trio', 'Cinematic Gold Trio', 'Metallic & Luxe', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', lineHeight: 1.02 },
    typography: { primary: { fontFamily: 'Cinzel', fontWeight: 800, fontSize: 62, letterSpacing: 0.06 } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFF4C2', '#D4AF37', '#7A4F00'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: true, speed: 0.9, intensity: 0.7 },
      stroke: { width: 1, color: '#1F1604' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFBEB', scale: 1.06 },
    animation: { entrance: 'blur-rise', durationMs: 280, sparkleParticles: true },
  }),
  p('editorial-type-stack', 'Editorial Type Stack', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'left', lineHeight: 0.98 },
    typography: { primary: { fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 60, casing: 'Title Case', letterSpacing: -0.01 } },
    surface: { colors: ['#F9FAFB'], shadow: { blur: 10, offsetY: 3, color: 'rgba(0,0,0,0.65)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F59E0B', scale: 1.04 },
    animation: { entrance: 'slide-up', durationMs: 220 },
  }),
  p('scarlet-vibes-stack', 'Scarlet Vibes Stack', 'Script & Editorial', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center-stagger', lineHeight: 0.96 },
    typography: { primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 74, letterSpacing: 0.02 } },
    surface: { colors: ['#FEE2E2'], stroke: { width: 2, color: '#450A0A' }, glow: { enabled: true, blur: 14, color: '#DC2626' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 200 },
  }),
  p('chroma-stack-pro', 'Chroma Stack Pro', 'Neon & Cyber', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', lineHeight: 0.96 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 66, letterSpacing: -0.02 } },
    surface: {
      fillType: 'linear-gradient',
      colors: ['#FDE047', '#F97316', '#EF4444'],
      gradientAngleDeg: 90,
      stroke: { width: 2.5, color: '#0B0C0E' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FFFFFF', scale: 1.12 },
    animation: { entrance: 'spring-pop', durationMs: 180 },
  }),
  p('side-justified-block', 'Side Justified', 'Clean & Minimal', {
    layout: { mode: 'side-justified', maxWordsPerGroup: 5, maxLines: 2, lineHeight: 1.05 },
    typography: { primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 60, letterSpacing: -0.01 } },
    animation: { entrance: 'slide-up', durationMs: 180 },
  }),
  p('stacked-reveal', 'Stacked Reveal', 'Clean & Minimal', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', lineHeight: 1.04 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 800, fontSize: 58, casing: 'UPPERCASE', letterSpacing: 0.04 } },
    surface: { colors: ['#F3F4F6'], shadow: { blur: 10, offsetY: 3, color: 'rgba(0,0,0,0.6)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F59E0B', scale: 1.05 },
    animation: { entrance: 'slide-up', durationMs: 220 },
  }),
  p('real-estate-pyramid-blur', 'Pyramid Blur', 'Clean & Minimal', {
    layout: { mode: 'pyramid', maxWordsPerGroup: 6, maxLines: 3, lineHeight: 1.04 },
    typography: { primary: { fontFamily: 'Cinzel', fontWeight: 700, fontSize: 56, letterSpacing: 0.06 } },
    surface: { colors: ['#F8FAFC'], shadow: { blur: 14, offsetY: 4, color: 'rgba(0,0,0,0.72)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#D4AF37', scale: 1.04 },
    animation: { entrance: 'blur-rise', durationMs: 270 },
  }),

  // ── Archetype 3: 3D Extruded & Volumetric Pop (8) ──────────────────────
  p('ranveer-3d-pop', 'Ranveer 3D Pop', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, perspective3D: { enabled: true, fov: 45, rotateX: 6, rotateY: 0, rotateZ: 0 } },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 80, letterSpacing: -0.02 } },
    surface: {
      colors: ['#FBBF24'],
      stroke: { width: 4, color: '#0B0C0E' },
      extrusion3D: { enabled: true, depth: 18, bevelSize: 2.2, sideColor: '#78350F', lightAngleDeg: 45 },
      shadow: { blur: 14, offsetY: 7, color: 'rgba(0,0,0,0.85)' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FEF08A', scale: 1.15 },
    animation: { entrance: 'spring-pop', durationMs: 190 },
  }),
  p('capcut-viral-3d', 'CapCut Viral 3D', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2 },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 84, letterSpacing: 0.01 } },
    surface: {
      colors: ['#FFFFFF'],
      stroke: { width: 5, color: '#000000' },
      extrusion3D: { enabled: true, depth: 16, bevelSize: 2.0, sideColor: '#272A33', lightAngleDeg: 50 },
      shadow: { blur: 12, offsetY: 6, color: 'rgba(0,0,0,0.85)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#22C55E', scale: 1.14 },
    animation: { entrance: 'spring-pop', durationMs: 170 },
  }),
  p('volumetric-shadow-yellow', 'Volumetric Yellow', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 74, letterSpacing: -0.02 } },
    surface: {
      colors: ['#FDE047'],
      stroke: { width: 4, color: '#111827' },
      extrusion3D: { enabled: true, depth: 14, bevelSize: 1.8, sideColor: '#854D0E', lightAngleDeg: 40 },
      shadow: { blur: 16, offsetX: 4, offsetY: 8, color: 'rgba(0,0,0,0.88)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.12 },
    animation: { entrance: 'spring-pop', durationMs: 185 },
  }),
  p('chisel-word-up', 'Chisel Word Up', '3D & Pop', {
    layout: { mode: 'single-word', maxWordsPerGroup: 1, maxLines: 1, position: { x: 0, y: 0.22 }, lineHeight: 1.05, perspective3D: { enabled: true, fov: 45, rotateX: 8, rotateY: -6, rotateZ: 0 } },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 108, letterSpacing: 0.01 } },
    surface: {
      colors: ['#F3F4F6'],
      stroke: { width: 5, color: '#0B0C0E' },
      extrusion3D: { enabled: true, depth: 20, bevelSize: 2.5, sideColor: '#272A33', lightAngleDeg: 55 },
      shadow: { blur: 14, offsetY: 8, color: 'rgba(0,0,0,0.85)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FDE047', scale: 1.12 },
    animation: { entrance: 'chisel-up', durationMs: 220 },
  }),
  p('yellow-spoken-pop', 'Yellow Spoken Pop', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 70, letterSpacing: -0.02 } },
    surface: {
      colors: ['#FFFFFF'],
      stroke: { width: 4.5, color: '#000000' },
      shadow: { blur: 10, offsetY: 5, color: 'rgba(0,0,0,0.82)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FACC15', scale: 1.14 },
    animation: { entrance: 'spring-pop', durationMs: 165 },
  }),
  p('sentence-pop-yellow', 'Sentence Pop Yellow', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 5, maxLines: 2, lineHeight: 1.14 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 60, casing: 'UPPERCASE', letterSpacing: -0.01 } },
    surface: {
      colors: ['#FDE047'],
      stroke: { width: 3.5, color: '#0B0C0E' },
      shadow: { blur: 12, offsetY: 4, color: 'rgba(0,0,0,0.8)' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FFFFFF', scale: 1.12 },
    animation: { entrance: 'spring-pop', durationMs: 175 },
  }),
  p('karaoke-pop-spring', 'Karaoke Pop Spring', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2 },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 72, letterSpacing: 0.01 } },
    surface: {
      colors: ['#E5E7EB'],
      stroke: { width: 4, color: '#0B0C0E' },
      extrusion3D: { enabled: true, depth: 10, bevelSize: 1.4, sideColor: '#1F2937', lightAngleDeg: 45 },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F59E0B', scale: 1.18 },
    animation: { entrance: 'spring-pop', durationMs: 160 },
  }),
  p('cyan-rise-bounce', 'Cyan Rise Bounce', '3D & Pop', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 74, letterSpacing: -0.02 } },
    surface: {
      colors: ['#FFFFFF'],
      stroke: { width: 4, color: '#083344' },
      extrusion3D: { enabled: true, depth: 12, bevelSize: 1.6, sideColor: '#0E7490', lightAngleDeg: 45 },
      glow: { enabled: true, blur: 12, color: '#06B6D4' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#22D3EE', scale: 1.14 },
    animation: { entrance: 'spring-pop', durationMs: 195 },
  }),

  // ── Archetype 4: Metallic, Liquid Gold & Gloss Sweeps (7) ──────────────
  p('metallic-chrome-italic', 'Chrome Italic', 'Metallic & Luxe', {
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 70, letterSpacing: 0.03, italic: true } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFFFFF', '#9CA3AF', '#374151'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: true, speed: 1.1, intensity: 0.72 },
      stroke: { width: 2.5, color: '#111827' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FFFFFF', scale: 1.08 },
    animation: { entrance: 'slide-up', durationMs: 180, sparkleParticles: true },
  }),
  p('liquid-gold-zoom', 'Liquid Gold Zoom', 'Metallic & Luxe', {
    typography: { primary: { fontFamily: 'Cinzel', fontWeight: 800, fontSize: 70, letterSpacing: 0.05 } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFF6D6', '#D4AF37', '#8A5A00'],
      gradientAngleDeg: 135,
      glossSweep: { enabled: true, speed: 1.35, intensity: 0.85 },
      stroke: { width: 1.5, color: '#2B1F06' },
      glow: { enabled: true, blur: 16, color: '#D4AF37' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FFFBEB', scale: 1.12 },
    animation: { entrance: 'spring-pop', durationMs: 240, sparkleParticles: true },
  }),
  p('shiny-cyan-sweep', 'Shiny Cyan Sweep', 'Metallic & Luxe', {
    typography: { primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 66, letterSpacing: 0.01 } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#ECFEFF', '#67E8F9', '#0E7490'],
      gradientAngleDeg: 120,
      glossSweep: { enabled: true, speed: 1.4, intensity: 0.8 },
      stroke: { width: 1.5, color: '#083344' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.08 },
    animation: { entrance: 'slide-up', durationMs: 200, sparkleParticles: true },
  }),
  p('crimson-gloss-reveal', 'Crimson Gloss', 'Metallic & Luxe', {
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, letterSpacing: 0.01 } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FEE2E2', '#EF4444', '#7F1D1D'],
      gradientAngleDeg: 160,
      glossSweep: { enabled: true, speed: 1.2, intensity: 0.78 },
      stroke: { width: 2, color: '#450A0A' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FECACA', scale: 1.1 },
    animation: { entrance: 'cross-dissolve', durationMs: 220, sparkleParticles: true },
  }),
  p('editorial-sparkle-luxe', 'Editorial Sparkle', 'Metallic & Luxe', {
    typography: { primary: { fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 64, casing: 'Title Case', italic: true } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFFDF2', '#E5C07B', '#9A6F26'],
      gradientAngleDeg: 145,
      glossSweep: { enabled: true, speed: 0.9, intensity: 0.65 },
      shadow: { blur: 14, offsetY: 4, color: 'rgba(0,0,0,0.78)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFBEB', scale: 1.06 },
    animation: { entrance: 'blur-rise', durationMs: 260, sparkleParticles: true },
  }),
  p('editorial-gold-stack', 'Editorial Gold Stack', 'Metallic & Luxe', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, lineHeight: 1.02 },
    typography: { primary: { fontFamily: 'Cinzel', fontWeight: 700, fontSize: 60, letterSpacing: 0.07 } },
    surface: {
      fillType: 'linear-gradient',
      colors: ['#FEF3C7', '#D4AF37', '#92400E'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: true, speed: 0.85, intensity: 0.55 },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.05 },
    animation: { entrance: 'blur-rise', durationMs: 250, sparkleParticles: true },
  }),
  p('editorial-gold-minimal', 'Gold Minimal', 'Metallic & Luxe', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 5, maxLines: 2 },
    typography: { primary: { fontFamily: 'Cinzel', fontWeight: 600, fontSize: 52, casing: 'Title Case', letterSpacing: 0.08 } },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FEF9E7', '#C8A24D', '#7D5A1C'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: true, speed: 0.7, intensity: 0.45 },
      shadow: { blur: 8, offsetY: 2, color: 'rgba(0,0,0,0.62)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFBEB', scale: 1.02 },
    animation: { entrance: 'cross-dissolve', durationMs: 240 },
  }),

  // ── Archetype 5: Neon Glow, Glitch & Cyber (9) ─────────────────────────
  p('beast-red-glow', 'Beast Red Glow', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 76, letterSpacing: 0.02 } },
    surface: {
      colors: ['#FEF2F2'],
      stroke: { width: 2, color: '#450A0A' },
      glow: { enabled: true, blur: 28, color: '#EF4444' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FCA5A5', scale: 1.14 },
    animation: { entrance: 'spring-pop', durationMs: 170 },
  }),
  p('orange-glow', 'Orange Neon Glow', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, letterSpacing: 0.01 } },
    surface: {
      colors: ['#FFF7ED'],
      stroke: { width: 1.5, color: '#431407' },
      glow: { enabled: true, blur: 26, color: '#F97316' },
    },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#FDBA74', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 180 },
  }),
  p('purple-glow', 'Purple Neon Glow', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 66, letterSpacing: 0.02 } },
    surface: {
      colors: ['#FAF5FF'],
      glow: { enabled: true, blur: 26, color: '#A855F7' },
    },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#E9D5FF', scale: 1.1 },
    animation: { entrance: 'slide-up', durationMs: 190 },
  }),
  p('amber-velocity-glow', 'Amber Velocity', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 66, letterSpacing: 0.02 } },
    surface: {
      colors: ['#FFFBEB'],
      glow: { enabled: true, blur: 24, color: '#F59E0B', flicker: true },
    },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#FBBF24', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 175 },
  }),
  p('flicker-neon-amber', 'Flicker Neon Amber', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 78, letterSpacing: 0.04 } },
    surface: {
      colors: ['#FEF3C7'],
      glow: { enabled: true, blur: 30, color: '#F59E0B', flicker: true },
      shadow: { blur: 0, offsetY: 0, color: 'rgba(0,0,0,0)' },
    },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#FDE047', scale: 1.08 },
    animation: { entrance: 'cross-dissolve', durationMs: 160 },
  }),
  p('neon-pulse-cycle', 'Neon Pulse Cycle', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 64, letterSpacing: 0.02 } },
    surface: {
      colors: ['#ECFEFF'],
      glow: { enabled: true, blur: 24, color: '#10B981', flicker: true },
    },
    activeWord: { highlightMode: 'glow-pulse', fillColor: '#6EE7B7', scale: 1.12 },
    animation: { entrance: 'spring-pop', durationMs: 170 },
  }),
  p('cosmic-gold-glitch', 'Cosmic RGB Glitch', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'JetBrains Mono', fontWeight: 800, fontSize: 58, letterSpacing: 0.04 } },
    surface: {
      colors: ['#F3F4F6'],
      glow: { enabled: true, blur: 12, color: '#F59E0B', flicker: true },
      glitchRGB: { enabled: true, offsetPx: 5 },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FDE047', scale: 1.08 },
    animation: { entrance: 'spring-pop', durationMs: 140 },
  }),
  p('cyber-electric-gradient', 'Cyber Electric', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 68, letterSpacing: 0.01, italic: true } },
    surface: {
      fillType: 'linear-gradient',
      colors: ['#22D3EE', '#3B82F6', '#A855F7'],
      gradientAngleDeg: 90,
      glow: { enabled: true, blur: 18, color: '#38BDF8' },
      glitchRGB: { enabled: true, offsetPx: 2.5 },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#FFFFFF', scale: 1.1 },
    animation: { entrance: 'slide-up', durationMs: 165 },
  }),
  p('electric-blue-editorial', 'Electric Blue', 'Neon & Cyber', {
    typography: { primary: { fontFamily: 'Inter', fontWeight: 900, fontSize: 64, letterSpacing: -0.02 } },
    surface: {
      colors: ['#EFF6FF'],
      stroke: { width: 1.5, color: '#1E3A8A' },
      glow: { enabled: true, blur: 22, color: '#3B82F6' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#60A5FA', scale: 1.08 },
    animation: { entrance: 'blur-rise', durationMs: 210 },
  }),

  // ── Archetype 6: Hollow Wireframe, X-Ray & Curved Paths (6) ────────────
  p('red-hollow-mask', 'Red Hollow Mask', 'Wireframe & Curved', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 1 },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 84, letterSpacing: 0.02 } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#EF4444'],
      stroke: { width: 3, color: '#EF4444' },
      glow: { enabled: true, blur: 10, color: '#DC2626' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', strokeColor: '#FFFFFF', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 190 },
  }),
  p('xray-keyword-flow', 'X-Ray Keyword Flow', 'Wireframe & Curved', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 1, curveArcDeg: 32 },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, letterSpacing: 0.03 } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#F3F4F6'],
      stroke: { width: 2.5, color: '#F3F4F6' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#F3F4F6', scale: 1.08 },
    animation: { entrance: 'slide-up', durationMs: 200 },
  }),
  p('perspective-xray', 'Perspective X-Ray', 'Wireframe & Curved', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 1, curveArcDeg: 48, perspective3D: { enabled: true, fov: 45, rotateX: 14, rotateY: -10, rotateZ: 0 } },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, letterSpacing: 0.03 } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#F3F4F6'],
      stroke: { width: 2.5, color: '#F3F4F6' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.08 },
    animation: { entrance: 'chisel-up', durationMs: 220 },
  }),
  p('perspective-xray-yellow', 'X-Ray Yellow Tilt', 'Wireframe & Curved', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 1, curveArcDeg: -36, perspective3D: { enabled: true, fov: 48, rotateX: -12, rotateY: 16, rotateZ: -3 } },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 74, letterSpacing: 0.02, italic: true } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#FDE047'],
      stroke: { width: 3, color: '#FDE047' },
      glow: { enabled: true, blur: 12, color: '#FACC15' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FDE047', scale: 1.1 },
    animation: { entrance: 'spring-pop', durationMs: 200 },
  }),
  p('wireframe-lavender-stack', 'Wireframe Lavender', 'Wireframe & Curved', {
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, curveArcDeg: 18, lineHeight: 0.98 },
    typography: { primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 64, letterSpacing: 0.02 } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#C4B5FD'],
      stroke: { width: 2.4, color: '#C4B5FD' },
      glow: { enabled: true, blur: 10, color: '#8B5CF6' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#DDD6FE', scale: 1.08 },
    animation: { entrance: 'blur-rise', durationMs: 240 },
  }),
  p('lime-curve-xray', 'Lime Curve X-Ray', 'Wireframe & Curved', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 1, curveArcDeg: -52, perspective3D: { enabled: true, fov: 46, rotateX: 10, rotateY: 8, rotateZ: 0 } },
    typography: { primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 66, letterSpacing: 0.03 } },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#A3E635'],
      stroke: { width: 2.8, color: '#A3E635' },
      glow: { enabled: true, blur: 14, color: '#84CC16' },
    },
    activeWord: { highlightMode: 'scale-pop', fillColor: '#BEF264', scale: 1.1 },
    animation: { entrance: 'slide-up', durationMs: 200 },
  }),

  // ── Archetype 7: Depth-Masked & Blend-Mode Overlays (4) ────────────────
  p('behind-head-bold', 'Behind Subject', 'Depth & Blend', {
    layout: { mode: 'single-word', maxWordsPerGroup: 1, maxLines: 1, position: { x: 0, y: -0.06 } },
    compositing: { behindSubject: true },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 124, letterSpacing: -0.01 } },
    surface: { colors: ['#F3F4F6'], shadow: { blur: 16, offsetY: 4, color: 'rgba(0,0,0,0.45)' } },
    activeWord: { highlightMode: 'none', fillColor: '#F3F4F6', scale: 1.0 },
    animation: { entrance: 'slide-up', durationMs: 240 },
  }),
  p('difference-blend', 'Difference Invert', 'Depth & Blend', {
    typography: { primary: { fontFamily: 'Inter', fontWeight: 900, fontSize: 82, letterSpacing: -0.03 } },
    surface: {
      colors: ['#FFFFFF'],
      shadow: { blur: 0, offsetY: 0, color: 'rgba(0,0,0,0)' },
      blendMode: 'difference',
    },
    activeWord: { highlightMode: 'none', fillColor: '#FFFFFF', scale: 1.0 },
    animation: { entrance: 'cross-dissolve', durationMs: 180 },
  }),
  p('crimson-block-overlay', 'Crimson Block', 'Depth & Blend', {
    compositing: { behindSubject: true },
    typography: { primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 96, letterSpacing: 0.01 } },
    surface: {
      colors: ['#DC2626'],
      shadow: { blur: 18, offsetY: 6, color: 'rgba(0,0,0,0.55)' },
    },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FEF2F2', scale: 1.05 },
    animation: { entrance: 'chisel-up', durationMs: 220 },
  }),
  p('red-brush-split', 'Red Brush Split', 'Depth & Blend', {
    typography: { primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 86, letterSpacing: 0.03 } },
    surface: {
      colors: ['#FFFFFF'],
      blendMode: 'overlay',
      shadow: { blur: 10, offsetY: 2, color: 'rgba(220,38,38,0.65)' },
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#FFFFFF',
      pill: { enabled: true, slidingSweep: true, color: '#DC2626', paddingX: 14, paddingY: 4, borderRadius: 2 },
    },
    animation: { entrance: 'slide-up', durationMs: 190 },
  }),

  // ── Archetype 8: Clean Editorial, Apple & Pill Sweeps (6) ──────────────
  p('apple-clean', 'Apple Clean', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 5, maxLines: 2 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 600, fontSize: 52, casing: 'as-spoken', letterSpacing: -0.02, stripPunctuation: false } },
    surface: { colors: ['#F9FAFB'], shadow: { blur: 12, offsetY: 2, color: 'rgba(0,0,0,0.55)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.02 },
    animation: { entrance: 'cross-dissolve', durationMs: 180 },
  }),
  p('street-interview-clean', 'Street Interview', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 800, fontSize: 56, casing: 'as-spoken', letterSpacing: -0.02, stripPunctuation: false } },
    surface: { colors: ['#FFFFFF'], stroke: { width: 2, color: '#0B0C0E' }, shadow: { blur: 10, offsetY: 3, color: 'rgba(0,0,0,0.7)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FDE047', scale: 1.05 },
    animation: { entrance: 'none', durationMs: 100 },
  }),
  p('sweep-highlight', 'Sliding Pill Sweep', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 700, fontSize: 54, casing: 'as-spoken', letterSpacing: -0.01, stripPunctuation: false } },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#0B0C0E',
      scale: 1,
      pill: { enabled: true, slidingSweep: true, color: '#F59E0B', paddingX: 12, paddingY: 4, borderRadius: 6 },
    },
    animation: { entrance: 'cross-dissolve', durationMs: 160 },
  }),
  p('smooth-cross-reveal', 'Smooth Cross Reveal', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 6, maxLines: 2, lineHeight: 1.18 },
    typography: { primary: { fontFamily: 'Inter', fontWeight: 500, fontSize: 48, casing: 'as-spoken', letterSpacing: -0.01, stripPunctuation: false } },
    surface: { colors: ['#E5E7EB'], shadow: { blur: 10, offsetY: 2, color: 'rgba(0,0,0,0.52)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#FFFFFF', scale: 1.0 },
    animation: { entrance: 'cross-dissolve', durationMs: 260 },
  }),
  p('red-italic-reveal', 'Red Italic Reveal', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2 },
    typography: { primary: { fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 58, casing: 'as-spoken', italic: true, stripPunctuation: false } },
    surface: { colors: ['#FFFFFF'], shadow: { blur: 12, offsetY: 3, color: 'rgba(0,0,0,0.72)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', scale: 1.05 },
    animation: { entrance: 'blur-rise', durationMs: 220 },
  }),
  p('crimson-editorial-depth', 'Crimson Editorial', 'Clean & Minimal', {
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 2, perspective3D: { enabled: true, fov: 45, rotateX: 4, rotateY: 0, rotateZ: 0 } },
    typography: { primary: { fontFamily: 'Playfair Display', fontWeight: 800, fontSize: 60, casing: 'Title Case', letterSpacing: -0.01 } },
    surface: { colors: ['#FEE2E2'], stroke: { width: 1, color: '#450A0A' }, shadow: { blur: 16, offsetY: 6, color: 'rgba(0,0,0,0.8)' } },
    activeWord: { highlightMode: 'color-flip', fillColor: '#EF4444', scale: 1.06 },
    animation: { entrance: 'blur-rise', durationMs: 240 },
  }),
];
