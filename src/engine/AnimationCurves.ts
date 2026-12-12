import type { CaptionStylePreset } from '@/types/preset';
import type { ComputedCaptionLayout, PositionedWord } from '@/engine/LayoutEngine';

export interface EntranceTransform {
  opacity: number;
  scaleX: number;
  scaleY: number;
  offsetY: number;
  rotateXRad: number;
}

export interface PillRect {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius: number;
}

export interface SparkleParticle {
  x: number;
  y: number;
  size: number;
  alpha: number;
  rotationRad: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number, overshoot = 1.70158): number {
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
}

/**
 * Pure deterministic kinetic entrance curve evaluator.
 * Guarantees 1:1 parity between live playback, timeline scrubbing, and Phase 4 export.
 */
export function evaluateEntrance(
  animation: CaptionStylePreset['animation'],
  elapsedSec: number,
): EntranceTransform {
  if (animation.entrance === 'none' || animation.durationMs <= 0) {
    return { opacity: 1, scaleX: 1, scaleY: 1, offsetY: 0, rotateXRad: 0 };
  }

  const durationSec = Math.max(0.05, animation.durationMs / 1000);
  const t = clamp01(elapsedSec / durationSec);

  switch (animation.entrance) {
    case 'spring-pop': {
      const s = Math.max(0.001, easeOutBack(t, 1.85));
      return {
        opacity: clamp01(t * 2.8),
        scaleX: s,
        scaleY: s,
        offsetY: (1 - easeOutCubic(t)) * -12,
        rotateXRad: 0,
      };
    }
    case 'blur-rise': {
      const e = easeOutCubic(t);
      return {
        opacity: e,
        scaleX: 0.92 + 0.08 * e,
        scaleY: 0.92 + 0.08 * e,
        offsetY: (1 - e) * -32,
        rotateXRad: 0,
      };
    }
    case 'slide-up': {
      const e = easeOutCubic(t);
      return {
        opacity: clamp01(t * 1.8),
        scaleX: 1,
        scaleY: 1,
        offsetY: (1 - e) * -46,
        rotateXRad: 0,
      };
    }
    case 'chisel-up': {
      const e = easeOutBack(t, 1.25);
      return {
        opacity: clamp01(t * 2.4),
        scaleX: 1,
        scaleY: 0.72 + 0.28 * e,
        offsetY: (1 - easeOutCubic(t)) * -38,
        rotateXRad: (1 - easeOutCubic(t)) * -0.58,
      };
    }
    case 'cross-dissolve':
    default: {
      const e = easeOutCubic(t);
      return {
        opacity: e,
        scaleX: 1,
        scaleY: 1,
        offsetY: 0,
        rotateXRad: 0,
      };
    }
  }
}

/**
 * Evaluates active-word pop scale at a given timestamp.
 */
export function evaluateActiveWordScale(
  word: PositionedWord,
  style: CaptionStylePreset,
  timeSec: number,
): number {
  if (!word.isActive) return 1.0;
  const { highlightMode, scale } = style.activeWord;
  if (highlightMode !== 'scale-pop' && highlightMode !== 'color-flip' && highlightMode !== 'glow-pulse') {
    return 1.0;
  }
  const wordElapsed = Math.max(0, timeSec - word.token.start);
  const popProgress = clamp01(wordElapsed / 0.14);
  const factor = easeOutBack(popProgress, 1.4);
  return 1 + (scale - 1) * factor;
}

/**
 * Computes the smoothly interpolating sliding highlight pill rectangle.
 * Transitions smoothly between the previous spoken word and the current active word.
 */
export function computeSlidingPillRect(
  layout: ComputedCaptionLayout,
  style: CaptionStylePreset,
  timeSec: number,
): PillRect | null {
  const pill = style.activeWord.pill;
  if (!pill.enabled || layout.words.length === 0) return null;

  const activeIdx = layout.words.findIndex((w) => w.isActive);
  const targetIdx = activeIdx >= 0 ? activeIdx : 0;
  const targetWord = layout.words[targetIdx];

  const makeRect = (w: PositionedWord): PillRect => ({
    x: w.x,
    y: w.y,
    width: w.width + pill.paddingX * 2,
    height: w.fontSize * 1.12 + pill.paddingY * 2,
    borderRadius: pill.borderRadius,
  });

  const targetRect = makeRect(targetWord);

  if (!pill.slidingSweep || targetIdx === 0) {
    return targetRect;
  }

  const prevWord = layout.words[targetIdx - 1];
  const prevRect = makeRect(prevWord);
  const elapsed = Math.max(0, timeSec - targetWord.token.start);
  const slideT = easeOutCubic(clamp01(elapsed / 0.13));

  return {
    x: prevRect.x + (targetRect.x - prevRect.x) * slideT,
    y: prevRect.y + (targetRect.y - prevRect.y) * slideT,
    width: prevRect.width + (targetRect.width - prevRect.width) * slideT,
    height: prevRect.height + (targetRect.height - prevRect.height) * slideT,
    borderRadius: pill.borderRadius,
  };
}

/**
 * Deterministic procedural sparkle glint particles for luxury metallic presets.
 */
export function computeSparkleParticles(
  boundsWidth: number,
  boundsHeight: number,
  timeSec: number,
  count = 6,
): SparkleParticle[] {
  const out: SparkleParticle[] = [];
  const halfW = Math.max(40, boundsWidth * 0.52);
  const halfH = Math.max(24, boundsHeight * 0.55);

  for (let i = 0; i < count; i++) {
    const seed = (i + 1) * 1.6180339;
    const cycle = (timeSec * 0.85 + seed * 0.73) % 1.0;
    // Triangle flash envelope
    const alpha = cycle < 0.5 ? cycle * 2.0 : (1.0 - cycle) * 2.0;
    const shapedAlpha = Math.pow(alpha, 3.0);

    const x = Math.sin(seed * 12.7 + i * 2.1) * halfW;
    const y = Math.cos(seed * 8.3 + i * 1.7) * halfH;
    const size = (10 + (i % 3) * 5) * (0.4 + 0.6 * shapedAlpha);

    out.push({
      x,
      y,
      size,
      alpha: shapedAlpha * 0.95,
      rotationRad: (seed * Math.PI) + timeSec * 0.35,
    });
  }

  return out;
}
