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
    maxWordsPerGroup: number;
    maxLines: number;
    alignment: 'center' | 'left' | 'right' | 'center-stagger';
    position: { x: number; y: number };
    lineHeight: number;
    curveArcDeg: number;
    perspective3D: {
      enabled: boolean;
      fov: number;
      rotateX: number;
      rotateY: number;
      rotateZ: number;
    };
  };

  typography: {
    primary: {
      fontFamily: string;
      fontWeight: number;
      fontSize: number;
      casing: 'UPPERCASE' | 'lowercase' | 'Title Case' | 'as-spoken';
      letterSpacing: number;
      wordSpacing: number;
      italic: boolean;
      stripPunctuation: boolean;
    };
    accentKeyword: {
      enabled: boolean;
      trigger: 'active-word' | 'longest-word' | 'numbers-and-caps' | 'every-nth';
      nthInterval?: number;
      fontFamily: string;
      fontSizeScale: number;
      casing: 'UPPERCASE' | 'lowercase' | 'Title Case' | 'as-spoken';
      offsetY: number;
      rotateDeg: number;
    };
  };

  surface: {
    fillType: 'solid' | 'linear-gradient' | 'metallic-chrome' | 'hollow-wireframe';
    colors: string[];
    gradientAngleDeg: number;
    glossSweep: {
      enabled: boolean;
      speed: number;
      intensity: number;
    };
    stroke: {
      width: number;
      color: string;
      secondaryWidth?: number;
      secondaryColor?: string;
    };
    extrusion3D: {
      enabled: boolean;
      depth: number;
      bevelSize: number;
      sideColor: string;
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
    scale: number;
    pill: {
      enabled: boolean;
      slidingSweep: boolean;
      color: string;
      paddingX: number;
      paddingY: number;
      borderRadius: number;
    };
  };

  compositing: {
    behindSubject: boolean;
  };

  animation: {
    entrance: 'none' | 'spring-pop' | 'blur-rise' | 'slide-up' | 'cross-dissolve' | 'chisel-up';
    durationMs: number;
    sparkleParticles: boolean;
  };
}
