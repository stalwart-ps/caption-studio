import * as THREE from 'three';
import type { CaptionStylePreset } from '@/types/preset';

export interface SurfaceUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: { value: number };
  uColor0: { value: THREE.Color };
  uColor1: { value: THREE.Color };
  uColor2: { value: THREE.Color };
  uColor3: { value: THREE.Color };
  uColorCount: { value: number };
  uAngleRad: { value: number };
  uIsMetallic: { value: number };
  uIsGradient: { value: number };
  uGlossEnabled: { value: number };
  uGlossSpeed: { value: number };
  uGlossIntensity: { value: number };
  uOpacity: { value: number };
  uBoundsMin: { value: THREE.Vector2 };
  uBoundsMax: { value: THREE.Vector2 };
  uFlicker: { value: number };
  uGlitchOffset: { value: number };
}

function parseHexToColor(hex: string | undefined, fallback = '#F3F4F6'): THREE.Color {
  try {
    return new THREE.Color(hex || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

export function createSurfaceUniforms(
  surface: CaptionStylePreset['surface'],
  timeSec: number,
  opacity: number,
  overridePrimaryHex?: string,
): SurfaceUniforms {
  const colors = surface.colors.length > 0 ? surface.colors : ['#F3F4F6'];
  const c0 = parseHexToColor(overridePrimaryHex ?? colors[0]);
  const c1 = parseHexToColor(colors[1] ?? colors[0]);
  const c2 = parseHexToColor(colors[2] ?? colors[1] ?? colors[0]);
  const c3 = parseHexToColor(colors[3] ?? colors[2] ?? colors[1] ?? colors[0]);

  const isMetallic = surface.fillType === 'metallic-chrome' ? 1.0 : 0.0;
  const isGradient =
    surface.fillType === 'linear-gradient' || surface.fillType === 'metallic-chrome' ? 1.0 : 0.0;

  return {
    uTime: { value: timeSec },
    uColor0: { value: c0 },
    uColor1: { value: c1 },
    uColor2: { value: c2 },
    uColor3: { value: c3 },
    uColorCount: { value: Math.min(4, Math.max(1, colors.length)) },
    uAngleRad: { value: (surface.gradientAngleDeg * Math.PI) / 180 },
    uIsMetallic: { value: isMetallic },
    uIsGradient: { value: isGradient },
    uGlossEnabled: { value: surface.glossSweep.enabled ? 1.0 : 0.0 },
    uGlossSpeed: { value: surface.glossSweep.speed },
    uGlossIntensity: { value: surface.glossSweep.intensity },
    uOpacity: { value: opacity },
    uBoundsMin: { value: new THREE.Vector2(-120, -40) },
    uBoundsMax: { value: new THREE.Vector2(120, 40) },
    uFlicker: { value: surface.glow.flicker ? 1.0 : 0.0 },
    uGlitchOffset: { value: surface.glitchRGB.enabled ? surface.glitchRGB.offsetPx : 0.0 },
  };
}

/**
 * Deterministic voltage flicker multiplier for neon cyber presets.
 * Returns ~1.0 most frames with brief realistic voltage dips.
 */
export function evaluateNeonFlicker(timeSec: number, enabled?: boolean): number {
  if (!enabled) return 1.0;
  const s1 = Math.sin(timeSec * 27.3);
  const s2 = Math.sin(timeSec * 61.7 + 1.4);
  const s3 = Math.sin(timeSec * 13.1 + 3.2);
  const wave = s1 * 0.45 + s2 * 0.35 + s3 * 0.2;
  if (wave < -0.72) return 0.35;
  if (wave < -0.52) return 0.68;
  return 0.92 + 0.08 * Math.abs(Math.sin(timeSec * 6.0));
}

const GRADIENT_VERTEX = /* glsl */ `
  varying vec2 vLocalPos;
  varying vec3 vNormalDir;
  void main() {
    vLocalPos = position.xy;
    vNormalDir = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GRADIENT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor0;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;
  uniform float uColorCount;
  uniform float uAngleRad;
  uniform float uIsMetallic;
  uniform float uIsGradient;
  uniform float uGlossEnabled;
  uniform float uGlossSpeed;
  uniform float uGlossIntensity;
  uniform float uOpacity;
  uniform vec2 uBoundsMin;
  uniform vec2 uBoundsMax;
  uniform float uFlicker;

  varying vec2 vLocalPos;
  varying vec3 vNormalDir;

  vec3 sampleStops(float t) {
    float c = clamp(t, 0.0, 1.0);
    if (uColorCount <= 1.5) return uColor0;
    if (uColorCount <= 2.5) return mix(uColor0, uColor1, c);
    if (uColorCount <= 3.5) {
      if (c < 0.5) return mix(uColor0, uColor1, c * 2.0);
      return mix(uColor1, uColor2, (c - 0.5) * 2.0);
    }
    if (c < 0.333) return mix(uColor0, uColor1, c * 3.0);
    if (c < 0.666) return mix(uColor1, uColor2, (c - 0.333) * 3.0);
    return mix(uColor2, uColor3, (c - 0.666) * 3.0);
  }

  void main() {
    vec2 size = max(uBoundsMax - uBoundsMin, vec2(1.0));
    vec2 uv = (vLocalPos - uBoundsMin) / size;
    vec2 centered = uv - vec2(0.5);

    vec2 dir = vec2(cos(uAngleRad), sin(uAngleRad));
    float gradT = clamp(dot(centered, dir) + 0.5, 0.0, 1.0);

    vec3 baseColor = uIsGradient > 0.5 ? sampleStops(gradT) : uColor0;

    // Metallic chrome adds a crisp specular horizon band responding to surface normal
    if (uIsMetallic > 0.5) {
      float band = sin((uv.y * 2.6 + uv.x * 0.35 + vNormalDir.y * 0.4) * 3.14159);
      float sheen = smoothstep(0.15, 0.95, abs(band));
      vec3 highlight = mix(baseColor, vec3(1.0, 0.99, 0.94), 0.38);
      baseColor = mix(baseColor * 0.78, highlight, sheen);
    }

    // Animated diagonal specular gloss sweep
    if (uGlossEnabled > 0.5) {
      float sweepPos = fract(uTime * max(0.15, uGlossSpeed * 0.35)) * 2.4 - 0.7;
      float diag = uv.x * 0.8 + (1.0 - uv.y) * 0.45;
      float dist = abs(diag - sweepPos);
      float gloss = exp(-(dist * dist) / 0.018) * clamp(uGlossIntensity, 0.0, 1.5);
      baseColor += vec3(1.0, 0.98, 0.92) * gloss * 0.85;
    }

    // Neon flicker modulation
    float flickerMul = 1.0;
    if (uFlicker > 0.5) {
      float f = sin(uTime * 27.3) * 0.5 + sin(uTime * 61.7) * 0.5;
      flickerMul = f < -0.7 ? 0.52 : 1.0;
    }

    gl_FragColor = vec4(baseColor * flickerMul, uOpacity);
  }
`;

/**
 * Resolves Three.js blending parameters for caption materials.
 * Note: true background-inverting `difference` blend mode is applied via CSS
 * `mix-blend-mode: difference` on the WebGL canvas overlay in CenterViewport
 * so WebGL captions invert luminosity against the underlying HTML5 <video>.
 */
export function resolveThreeBlending(
  blendMode: CaptionStylePreset['surface']['blendMode'],
): THREE.Blending {
  switch (blendMode) {
    case 'screen':
      return THREE.AdditiveBlending;
    case 'overlay':
      return THREE.NormalBlending;
    case 'difference':
    case 'normal':
    default:
      return THREE.NormalBlending;
  }
}

/**
 * Builds a custom ShaderMaterial for multi-stop linear/metallic chrome gradients,
 * animated diagonal specular gloss sweeps, and neon flicker.
 * Compatible with both troika-three-text meshes and THREE.ExtrudeGeometry front faces.
 */
export function createSurfaceShaderMaterial(
  surface: CaptionStylePreset['surface'],
  timeSec: number,
  opacity: number,
  bounds?: { minX: number; minY: number; maxX: number; maxY: number },
  overridePrimaryHex?: string,
): THREE.ShaderMaterial {
  const uniforms = createSurfaceUniforms(surface, timeSec, opacity, overridePrimaryHex);
  if (bounds) {
    uniforms.uBoundsMin.value.set(bounds.minX, bounds.minY);
    uniforms.uBoundsMax.value.set(bounds.maxX, bounds.maxY);
  }

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: GRADIENT_VERTEX,
    fragmentShader: GRADIENT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: resolveThreeBlending(surface.blendMode),
  });
}

/**
 * Builds a directional-lit StandardMaterial for 3D extruded bevel/side walls.
 */
export function createExtrusionSideMaterial(
  sideColorHex: string,
  opacity: number,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: parseHexToColor(sideColorHex, '#1E2128'),
    metalness: 0.35,
    roughness: 0.45,
    transparent: opacity < 1,
    opacity,
  });
}

/**
 * Dual-pass glow halo material (used behind the crisp foreground glyph pass).
 */
export function createGlowLayerMaterial(
  colorHex: string,
  opacity: number,
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: parseHexToColor(colorHex, '#F59E0B'),
    transparent: true,
    opacity: Math.max(0, Math.min(1, opacity)),
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * RGB chromatic aberration glitch pass material (R/C offset clones).
 */
export function createGlitchChannelMaterial(
  channelHex: '#FF2A55' | '#00E5FF',
  opacity: number,
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(channelHex),
    transparent: true,
    opacity: Math.max(0, Math.min(1, opacity)),
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
