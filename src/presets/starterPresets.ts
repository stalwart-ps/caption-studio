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

type StarterPresetOverrides = Omit<Partial<CaptionStylePreset>, 'typography'> &
  Pick<CaptionStylePreset, 'id' | 'name' | 'category'> & {
    typography?: {
      primary?: Omit<CaptionStylePreset['typography']['primary'], 'wordSpacing'> & { wordSpacing?: number };
      accentKeyword?: CaptionStylePreset['typography']['accentKeyword'];
    };
  };

function createBasePreset(
  overrides: StarterPresetOverrides,
): CaptionStylePreset {
  return {
    schemaVersion: 2,
    isBuiltIn: true,
    layout: {
      mode: 'phrase-flow',
      maxWordsPerGroup: 4,
      maxLines: 2,
      alignment: 'center',
      position: { x: 0, y: 0.24 },
      lineHeight: 1.15,
      curveArcDeg: 0,
      perspective3D: {
        enabled: false,
        fov: 45,
        rotateX: 0,
        rotateY: 0,
        rotateZ: 0,
      },
      ...overrides.layout,
    },
    typography: {
      primary: {
        fontFamily: 'Inter',
        fontWeight: 800,
        fontSize: 64,
        casing: 'UPPERCASE',
        letterSpacing: -0.02,
        italic: false,
        stripPunctuation: true,
        ...overrides.typography?.primary,
        wordSpacing: overrides.typography?.primary?.wordSpacing ?? 1.0,
      },
      accentKeyword: {
        enabled: false,
        trigger: 'longest-word',
        fontFamily: 'Caveat',
        fontSizeScale: 1.32,
        casing: 'as-spoken',
        offsetY: 10,
        rotateDeg: -4,
        ...overrides.typography?.accentKeyword,
      },
    },
    surface: {
      fillType: 'solid',
      colors: ['#F3F4F6'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0.4 },
      stroke: { width: 0, color: '#000000' },
      extrusion3D: {
        enabled: false,
        depth: 10,
        bevelSize: 1.5,
        sideColor: '#1E2128',
        lightAngleDeg: 45,
      },
      shadow: { blur: 10, offsetX: 0, offsetY: 4, color: 'rgba(0,0,0,0.65)' },
      glow: { enabled: false, blur: 16, color: '#F59E0B', flicker: false },
      glitchRGB: { enabled: false, offsetPx: 3 },
      blendMode: 'normal',
      ...overrides.surface,
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#F59E0B',
      scale: 1.08,
      pill: {
        enabled: false,
        slidingSweep: true,
        color: '#F59E0B',
        paddingX: 12,
        paddingY: 4,
        borderRadius: 4,
      },
      ...overrides.activeWord,
    },
    compositing: {
      behindSubject: false,
      ...overrides.compositing,
    },
    animation: {
      entrance: 'spring-pop',
      durationMs: 180,
      sparkleParticles: false,
      ...overrides.animation,
    },
    id: overrides.id,
    name: overrides.name,
    category: overrides.category,
  };
}

/**
 * 16 built-in starter presets covering all 8 style families from spec.md Section 5.
 * Phase 5 expands this library to the full 59-template pack.
 */
export const STARTER_PRESETS: CaptionStylePreset[] = [
  // ── 1. 3D Extruded & Volumetric Pop ────────────────────────────────────
  createBasePreset({
    id: 'amber-3d-pop',
    name: 'Amber 3D Pop',
    category: '3D & Pop',
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 78, casing: 'UPPERCASE', letterSpacing: -0.02, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Caveat', fontSizeScale: 1.25, casing: 'as-spoken', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#FBBF24'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 4, color: '#0B0C0E' },
      extrusion3D: { enabled: true, depth: 16, bevelSize: 2.2, sideColor: '#78350F', lightAngleDeg: 45 },
      shadow: { blur: 12, offsetX: 0, offsetY: 6, color: 'rgba(0,0,0,0.8)' },
      glow: { enabled: false, blur: 0, color: '#F59E0B' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    animation: { entrance: 'spring-pop', durationMs: 200, sparkleParticles: false },
  }),
  createBasePreset({
    id: 'chisel-word-up',
    name: 'Chisel Word Up',
    category: '3D & Pop',
    layout: { mode: 'single-word', maxWordsPerGroup: 1, maxLines: 1, alignment: 'center', position: { x: 0, y: 0.22 }, lineHeight: 1.05, curveArcDeg: 0, perspective3D: { enabled: true, fov: 45, rotateX: 8, rotateY: -6, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 108, casing: 'UPPERCASE', letterSpacing: 0.01, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Anton', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#F3F4F6'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 5, color: '#0B0C0E' },
      extrusion3D: { enabled: true, depth: 20, bevelSize: 2.5, sideColor: '#272A33', lightAngleDeg: 55 },
      shadow: { blur: 14, offsetX: 0, offsetY: 8, color: 'rgba(0,0,0,0.85)' },
      glow: { enabled: false, blur: 0, color: '#F59E0B' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#FDE047',
      scale: 1.12,
      pill: { enabled: false, slidingSweep: false, color: '#F59E0B', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
    animation: { entrance: 'chisel-up', durationMs: 220, sparkleParticles: false },
  }),

  // ── 2. Mixed-Font & Script-Accent Stacks ───────────────────────────────
  createBasePreset({
    id: 'script-accent-stack',
    name: 'Script Editorial',
    category: 'Script & Editorial',
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center', position: { x: 0, y: 0.2 }, lineHeight: 1.02, curveArcDeg: 0, perspective3D: { enabled: false, fov: 45, rotateX: 0, rotateY: 0, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 66, casing: 'UPPERCASE', letterSpacing: 0.03, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: true, trigger: 'longest-word', fontFamily: 'Caveat', fontSizeScale: 1.42, casing: 'lowercase', offsetY: 12, rotateDeg: -5 },
    },
    activeWord: {
      highlightMode: 'accent-font-swap',
      fillColor: '#F3F4F6',
      scale: 1.06,
      pill: { enabled: false, slidingSweep: false, color: '#F59E0B', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
    animation: { entrance: 'blur-rise', durationMs: 240, sparkleParticles: false },
  }),
  createBasePreset({
    id: 'crimson-script-overlap',
    name: 'Crimson Script',
    category: 'Script & Editorial',
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 2, alignment: 'center', position: { x: 0, y: 0.22 }, lineHeight: 1.08, curveArcDeg: 0, perspective3D: { enabled: false, fov: 45, rotateX: 0, rotateY: 0, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Cinzel', fontWeight: 700, fontSize: 58, casing: 'UPPERCASE', letterSpacing: 0.05, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: true, trigger: 'active-word', fontFamily: 'Great Vibes', fontSizeScale: 1.48, casing: 'Title Case', offsetY: 14, rotateDeg: -4 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#FFFFFF'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 1.5, color: '#111111' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 14, offsetX: 0, offsetY: 5, color: 'rgba(0,0,0,0.85)' },
      glow: { enabled: true, blur: 14, color: '#DC2626' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#EF4444',
      scale: 1.1,
      pill: { enabled: false, slidingSweep: false, color: '#EF4444', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
    animation: { entrance: 'slide-up', durationMs: 210, sparkleParticles: false },
  }),

  // ── 3. Trio & Architectural Stacks ─────────────────────────────────────
  createBasePreset({
    id: 'staggered-hero-trio',
    name: 'Hero Trio Stack',
    category: 'Script & Editorial',
    layout: { mode: 'stacked-trio', maxWordsPerGroup: 3, maxLines: 3, alignment: 'center-stagger', position: { x: 0, y: 0.2 }, lineHeight: 0.96, curveArcDeg: 0, perspective3D: { enabled: false, fov: 45, rotateX: 0, rotateY: 0, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, casing: 'UPPERCASE', letterSpacing: -0.03, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'longest-word', fontFamily: 'Caveat', fontSizeScale: 1.2, casing: 'as-spoken', offsetY: 0, rotateDeg: 0 },
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#F59E0B',
      scale: 1.08,
      pill: { enabled: false, slidingSweep: false, color: '#F59E0B', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
    animation: { entrance: 'blur-rise', durationMs: 260, sparkleParticles: false },
  }),
  createBasePreset({
    id: 'side-justified-block',
    name: 'Side Justified',
    category: 'Clean & Minimal',
    layout: { mode: 'side-justified', maxWordsPerGroup: 5, maxLines: 2, alignment: 'center', position: { x: 0, y: 0.24 }, lineHeight: 1.05, curveArcDeg: 0, perspective3D: { enabled: false, fov: 45, rotateX: 0, rotateY: 0, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Space Grotesk', fontWeight: 800, fontSize: 60, casing: 'UPPERCASE', letterSpacing: -0.01, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    animation: { entrance: 'slide-up', durationMs: 180, sparkleParticles: false },
  }),

  // ── 4. Metallic, Liquid Gold & Gloss Sweeps ────────────────────────────
  createBasePreset({
    id: 'liquid-gold-luxe',
    name: 'Liquid Gold',
    category: 'Metallic & Luxe',
    typography: {
      primary: { fontFamily: 'Cinzel', fontWeight: 800, fontSize: 68, casing: 'UPPERCASE', letterSpacing: 0.04, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Georgia', fontSizeScale: 1.2, casing: 'Title Case', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFF6D6', '#D4AF37', '#8A5A00'],
      gradientAngleDeg: 135,
      glossSweep: { enabled: true, speed: 1.3, intensity: 0.85 },
      stroke: { width: 1.5, color: '#2B1F06' },
      extrusion3D: { enabled: false, depth: 8, bevelSize: 1, sideColor: '#5C3D00', lightAngleDeg: 35 },
      shadow: { blur: 12, offsetX: 0, offsetY: 5, color: 'rgba(0,0,0,0.78)' },
      glow: { enabled: true, blur: 16, color: '#D4AF37' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    animation: { entrance: 'cross-dissolve', durationMs: 260, sparkleParticles: true },
  }),
  createBasePreset({
    id: 'chrome-italic',
    name: 'Chrome Italic',
    category: 'Metallic & Luxe',
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 70, casing: 'UPPERCASE', letterSpacing: 0.03, italic: true, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'metallic-chrome',
      colors: ['#FFFFFF', '#9CA3AF', '#374151'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: true, speed: 1.1, intensity: 0.7 },
      stroke: { width: 2.5, color: '#111827' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#111827', lightAngleDeg: 45 },
      shadow: { blur: 10, offsetX: 0, offsetY: 4, color: 'rgba(0,0,0,0.75)' },
      glow: { enabled: false, blur: 0, color: '#FFFFFF' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    animation: { entrance: 'slide-up', durationMs: 180, sparkleParticles: true },
  }),

  // ── 5. Neon Glow, Glitch & Cyber ───────────────────────────────────────
  createBasePreset({
    id: 'amber-velocity-glow',
    name: 'Amber Neon Glow',
    category: 'Neon & Cyber',
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 800, fontSize: 66, casing: 'UPPERCASE', letterSpacing: 0.02, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#FFFBEB'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 0, color: '#000000' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 0, offsetX: 0, offsetY: 0, color: 'rgba(0,0,0,0)' },
      glow: { enabled: true, blur: 24, color: '#F59E0B', flicker: true },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    activeWord: {
      highlightMode: 'glow-pulse',
      fillColor: '#FBBF24',
      scale: 1.1,
      pill: { enabled: false, slidingSweep: false, color: '#F59E0B', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
  }),
  createBasePreset({
    id: 'beast-red-glow',
    name: 'Crimson Glow',
    category: 'Neon & Cyber',
    typography: {
      primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 76, casing: 'UPPERCASE', letterSpacing: 0.02, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Anton', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#FEF2F2'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 2, color: '#450A0A' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 8, offsetX: 0, offsetY: 3, color: 'rgba(0,0,0,0.6)' },
      glow: { enabled: true, blur: 28, color: '#EF4444', flicker: false },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
    activeWord: {
      highlightMode: 'scale-pop',
      fillColor: '#FCA5A5',
      scale: 1.14,
      pill: { enabled: false, slidingSweep: false, color: '#EF4444', paddingX: 10, paddingY: 4, borderRadius: 4 },
    },
  }),
  createBasePreset({
    id: 'cosmic-gold-glitch',
    name: 'RGB Glitch',
    category: 'Neon & Cyber',
    typography: {
      primary: { fontFamily: 'JetBrains Mono', fontWeight: 800, fontSize: 60, casing: 'UPPERCASE', letterSpacing: 0.04, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'JetBrains Mono', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#F3F4F6'],
      gradientAngleDeg: 90,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 0, color: '#000000' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 8, offsetX: 0, offsetY: 2, color: 'rgba(0,0,0,0.7)' },
      glow: { enabled: true, blur: 10, color: '#F59E0B', flicker: true },
      glitchRGB: { enabled: true, offsetPx: 5 },
      blendMode: 'normal',
    },
    animation: { entrance: 'spring-pop', durationMs: 140, sparkleParticles: false },
  }),

  // ── 6. Hollow Wireframe, X-Ray & Curved Paths ──────────────────────────
  createBasePreset({
    id: 'curved-xray',
    name: 'Curved Wireframe',
    category: 'Wireframe & Curved',
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 4, maxLines: 1, alignment: 'center', position: { x: 0, y: 0.25 }, lineHeight: 1.1, curveArcDeg: 48, perspective3D: { enabled: true, fov: 45, rotateX: 14, rotateY: -8, rotateZ: 0 } },
    typography: {
      primary: { fontFamily: 'Montserrat', fontWeight: 900, fontSize: 68, casing: 'UPPERCASE', letterSpacing: 0.03, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#F3F4F6'],
      gradientAngleDeg: 90,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 2.5, color: '#F3F4F6' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 6, offsetX: 0, offsetY: 2, color: 'rgba(0,0,0,0.4)' },
      glow: { enabled: false, blur: 0, color: '#F3F4F6' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
  }),
  createBasePreset({
    id: 'perspective-xray-yellow',
    name: 'Perspective X-Ray',
    category: 'Wireframe & Curved',
    layout: { mode: 'phrase-flow', maxWordsPerGroup: 3, maxLines: 1, alignment: 'center', position: { x: 0, y: 0.22 }, lineHeight: 1.1, curveArcDeg: -36, perspective3D: { enabled: true, fov: 48, rotateX: -12, rotateY: 16, rotateZ: -3 } },
    typography: {
      primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 74, casing: 'UPPERCASE', letterSpacing: 0.02, italic: true, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Anton', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'hollow-wireframe',
      colors: ['#FDE047'],
      gradientAngleDeg: 90,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 3, color: '#FDE047' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 0, offsetX: 0, offsetY: 0, color: 'rgba(0,0,0,0)' },
      glow: { enabled: true, blur: 12, color: '#FACC15' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
  }),

  // ── 7. Depth-Masked & Blend-Mode Overlays ──────────────────────────────
  createBasePreset({
    id: 'behind-head-bold',
    name: 'Behind Subject',
    category: 'Depth & Blend',
    compositing: { behindSubject: true },
    typography: {
      primary: { fontFamily: 'Anton', fontWeight: 900, fontSize: 112, casing: 'UPPERCASE', letterSpacing: -0.01, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Anton', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#F3F4F6'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 0, color: '#000000' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 16, offsetX: 0, offsetY: 4, color: 'rgba(0,0,0,0.45)' },
      glow: { enabled: false, blur: 0, color: '#000000' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'normal',
    },
  }),
  createBasePreset({
    id: 'difference-blend',
    name: 'Difference Invert',
    category: 'Depth & Blend',
    typography: {
      primary: { fontFamily: 'Inter', fontWeight: 900, fontSize: 82, casing: 'UPPERCASE', letterSpacing: -0.03, italic: false, stripPunctuation: true },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'UPPERCASE', offsetY: 0, rotateDeg: 0 },
    },
    surface: {
      fillType: 'solid',
      colors: ['#FFFFFF'],
      gradientAngleDeg: 180,
      glossSweep: { enabled: false, speed: 1, intensity: 0 },
      stroke: { width: 0, color: '#000000' },
      extrusion3D: { enabled: false, depth: 0, bevelSize: 0, sideColor: '#000000', lightAngleDeg: 45 },
      shadow: { blur: 0, offsetX: 0, offsetY: 0, color: 'rgba(0,0,0,0)' },
      glow: { enabled: false, blur: 0, color: '#000000' },
      glitchRGB: { enabled: false, offsetPx: 0 },
      blendMode: 'difference',
    },
  }),

  // ── 8. Clean Editorial, Apple & Pill Sweeps ────────────────────────────
  createBasePreset({
    id: 'studio-clean-pill',
    name: 'Sliding Pill',
    category: 'Clean & Minimal',
    typography: {
      primary: { fontFamily: 'Inter', fontWeight: 700, fontSize: 54, casing: 'as-spoken', letterSpacing: -0.01, italic: false, stripPunctuation: false },
      accentKeyword: { enabled: false, trigger: 'active-word', fontFamily: 'Inter', fontSizeScale: 1, casing: 'as-spoken', offsetY: 0, rotateDeg: 0 },
    },
    activeWord: {
      highlightMode: 'color-flip',
      fillColor: '#0B0C0E',
      scale: 1,
      pill: { enabled: true, slidingSweep: true, color: '#F59E0B', paddingX: 12, paddingY: 4, borderRadius: 6 },
    },
    animation: { entrance: 'cross-dissolve', durationMs: 160, sparkleParticles: false },
  }),
];
