import type { CaptionStylePreset } from '@/types/preset';
import type { WordToken } from '@/types/transcript';
import type { AspectRatio } from '@/utils/format';
import { applyCasing } from '@/utils/format';
import { detectScriptAndRTL, type ScriptKind } from '@/engine/FontRegistry';

export const REF_HEIGHT = 1080;

/**
 * Normalized stage dimensions relative to the 1080 reference height.
 * - 9:16 -> 607.5 x 1080
 * - 1:1  -> 1080 x 1080
 * - 16:9 -> 1920 x 1080
 */
export function getStageDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: REF_HEIGHT };
    case '1:1':
      return { width: 1080, height: REF_HEIGHT };
    case '9:16':
    default:
      return { width: 607.5, height: REF_HEIGHT };
  }
}

/**
 * Safe usable caption width leaving a clean 6% margin on both left and right edges.
 */
export function getMaxSafeWidth(stageWidth: number): number {
  return stageWidth * 0.88;
}

/**
 * Computes the effective horizontal span of a line, accounting for the outer chord
 * projection when Troika cylindrical curving (`curveArcDeg !== 0`) is active.
 */
export function computeCurvedHorizontalSpan(
  lineWidth: number,
  lineFontSize: number,
  curveArcDeg: number,
): number {
  if (Math.abs(curveArcDeg) <= 1 || lineWidth <= 0) return lineWidth;
  const radius = 18000 / Math.max(12, Math.abs(curveArcDeg));
  const halfAngle = Math.min(Math.PI / 2, lineWidth / (2 * radius));
  const outerRadius = radius + lineFontSize * 0.55;
  const curvedChord = 2 * outerRadius * Math.sin(halfAngle);
  return Math.max(lineWidth, curvedChord);
}

export interface PositionedWord {
  token: WordToken;
  displayText: string;
  fontFamily: string;
  fontSize: number;
  isActive: boolean;
  isAccent: boolean;
  isRTL: boolean;
  script: ScriptKind;
  lineIndex: number;
  x: number; // Center X in 1080p-reference coordinates (relative to group anchor)
  y: number; // Center Y in 1080p-reference coordinates (Y-up in Three.js)
  width: number; // Unscaled measured or estimated width in 1080p-reference px
  height: number;
  scale: number; // Current animated scale factor (1.0 for inactive words)
  effectiveWidth: number; // Scale- and pill-aware horizontal footprint used for X layout
  offsetY: number;
  rotateRad: number;
}

export interface LayoutOptions {
  /** Accurate measured mesh widths keyed by WordToken.id (from Troika blockBounds / ExtrudeGeometry Box3). */
  measuredWidths?: ReadonlyMap<string, number>;
  /** Current animated scale multipliers keyed by WordToken.id. */
  wordScales?: ReadonlyMap<string, number>;
}

export interface ComputedCaptionLayout {
  groupId: string;
  groupStart: number;
  groupEnd: number;
  words: PositionedWord[];
  activeWord: PositionedWord | null;
  totalWidth: number;
  totalHeight: number;
  maxSafeWidth: number;
  fitScale: number;
  isRTL: boolean;
}

export interface WordGroup {
  id: string;
  words: WordToken[];
  start: number;
  end: number;
}

/**
 * Groups the flat transcript word list into display blocks respecting
 * `layout.mode`, `layout.maxWordsPerGroup`, and manual `lineBreakAfter` splits.
 */
export function groupTranscriptWords(
  words: WordToken[],
  layout: CaptionStylePreset['layout'],
): WordGroup[] {
  if (words.length === 0) return [];

  const maxPerGroup =
    layout.mode === 'single-word'
      ? 1
      : layout.mode === 'stacked-trio'
        ? Math.min(3, Math.max(1, layout.maxWordsPerGroup || 3))
        : Math.max(1, Math.min(8, layout.maxWordsPerGroup));

  const groups: WordGroup[] = [];
  let buffer: WordToken[] = [];

  for (let i = 0; i < words.length; i++) {
    const token = words[i];
    buffer.push(token);

    const hitLimit = buffer.length >= maxPerGroup;
    const hitManualBreak = Boolean(token.lineBreakAfter);
    const isLast = i === words.length - 1;

    if (hitLimit || hitManualBreak || isLast) {
      groups.push({
        id: `grp-${buffer[0].id}-${buffer.length}`,
        words: buffer,
        start: buffer[0].start,
        end: buffer[buffer.length - 1].end,
      });
      buffer = [];
    }
  }

  return groups;
}

export function findActiveGroupAtTime(groups: WordGroup[], timeSec: number): WordGroup | null {
  if (groups.length === 0) return null;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    // Hold caption briefly during micro-pauses until next group starts
    const nextStart = i < groups.length - 1 ? groups[i + 1].start : g.end + 0.35;
    if (timeSec >= g.start && timeSec < nextStart) {
      return g;
    }
  }
  if (timeSec < groups[0].start) return groups[0];
  return groups[groups.length - 1];
}

function shouldTriggerAccent(
  token: WordToken,
  indexInGroup: number,
  longestIdx: number,
  isActive: boolean,
  accent: CaptionStylePreset['typography']['accentKeyword'],
): boolean {
  if (!accent.enabled) return false;
  if (token.isAccentKeyword) return true;

  switch (accent.trigger) {
    case 'active-word':
      return isActive;
    case 'longest-word':
      return indexInGroup === longestIdx;
    case 'numbers-and-caps':
      return /\d/.test(token.word) || (token.word.length >= 2 && token.word === token.word.toUpperCase());
    case 'every-nth': {
      const n = Math.max(2, accent.nthInterval ?? 3);
      return (indexInGroup + 1) % n === 0;
    }
    default:
      return false;
  }
}

/**
 * Deterministic inter-word horizontal gap in 1080p-reference px.
 * Ensures explicit, predictable spacing between individually positioned word meshes
 * regardless of trimmed strings, letter spacing, or stroke thickness.
 */
export function computeSpaceWidth(
  fontSize: number,
  wordSpacingMultiplier = 1.0,
  letterSpacingEm = 0,
  strokeWidth = 0,
): number {
  const safeMultiplier = Number.isFinite(wordSpacingMultiplier) ? wordSpacingMultiplier : 1.0;
  const raw =
    fontSize * 0.30 * safeMultiplier +
    letterSpacingEm * fontSize +
    strokeWidth * 0.5;
  return Math.max(fontSize * 0.12, raw);
}

/**
 * Fast width heuristic in 1080p-reference px so word spacing, pills,
 * and centered/staggered lines align immediately before SDF worker callbacks finish.
 */
export function estimateWordWidth(
  text: string,
  fontSize: number,
  letterSpacingEm: number,
  isScript: boolean,
): number {
  const trimmed = text.trim();
  const avgGlyphRatio = isScript ? 0.5 : 0.62;
  const charCount = Math.max(1, trimmed.length);
  const trackingPx = letterSpacingEm * fontSize * Math.max(0, charCount - 1);
  return Math.max(fontSize * 0.45, charCount * fontSize * avgGlyphRatio + trackingPx);
}

function defaultActiveWordScale(
  isActive: boolean,
  tokenStart: number,
  style: CaptionStylePreset,
  timeSec: number,
): number {
  if (!isActive) return 1.0;
  const { highlightMode, scale } = style.activeWord;
  if (highlightMode !== 'scale-pop' && highlightMode !== 'color-flip' && highlightMode !== 'glow-pulse') {
    return 1.0;
  }
  const wordElapsed = Math.max(0, timeSec - tokenStart);
  const t = Math.max(0, Math.min(1, wordElapsed / 0.14));
  const overshoot = 1.4;
  const c3 = overshoot + 1;
  const factor = 1 + c3 * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
  return 1 + (scale - 1) * factor;
}

function splitIntoLines(
  items: PositionedWord[],
  layout: CaptionStylePreset['layout'],
  maxStageWidthPx: number,
  spaceWidth: number,
): PositionedWord[][] {
  if (items.length === 0) return [];

  if (layout.mode === 'single-word') {
    return [[items[0]]];
  }

  if (layout.mode === 'stacked-trio') {
    return items.slice(0, Math.max(1, layout.maxLines, 3)).map((w) => [w]);
  }

  if (layout.mode === 'pyramid' && items.length >= 3) {
    // Classic 1 -> 2 -> rest pyramid visual hierarchy
    const lines: PositionedWord[][] = [[items[0]]];
    lines.push(items.slice(1, 3));
    if (items.length > 3) {
      lines.push(items.slice(3));
    }
    return lines.slice(0, Math.max(1, layout.maxLines));
  }

  // Natural greedy wrapping for phrase-flow & side-justified
  const lines: PositionedWord[][] = [];
  let current: PositionedWord[] = [];
  let currentWidth = 0;

  for (const item of items) {
    const needed =
      current.length === 0
        ? item.effectiveWidth
        : currentWidth + spaceWidth + item.effectiveWidth;
    if (
      current.length > 0 &&
      needed > maxStageWidthPx &&
      lines.length + 1 < Math.max(1, layout.maxLines)
    ) {
      lines.push(current);
      current = [item];
      currentWidth = item.effectiveWidth;
    } else {
      current.push(item);
      currentWidth = needed;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

/**
 * Computes full normalized 1080p-reference caption geometry for a word group.
 * Both Troika SDF and 3D ExtrudeGeometry renderers consume this identical layout.
 */
export function computeCaptionLayout(
  group: WordGroup,
  style: CaptionStylePreset,
  timeSec: number,
  stageWidthRef: number,
  options?: LayoutOptions,
): ComputedCaptionLayout {
  const { typography, layout, activeWord: activeCfg, surface } = style;
  const maxSafeWidth = getMaxSafeWidth(stageWidthRef);
  const wordSpacingMultiplier = typography.primary.wordSpacing ?? 1.0;
  const strokeWidth = Math.max(0, surface.stroke.width ?? 0);
  const strokePadX = strokeWidth * 2;
  const isScalePopMode =
    activeCfg.highlightMode === 'scale-pop' ||
    activeCfg.highlightMode === 'color-flip' ||
    activeCfg.highlightMode === 'glow-pulse';

  // Identify longest word in group for `accentKeyword.trigger === 'longest-word'`
  let longestIdx = 0;
  let longestLen = -1;
  for (let i = 0; i < group.words.length; i++) {
    const len = group.words[i].word.replace(/[^a-zA-Z0-9\u0900-\u097F\u0600-\u06FF]/g, '').length;
    if (len > longestLen) {
      longestLen = len;
      longestIdx = i;
    }
  }

  const rawTextAll = group.words.map((w) => w.word).join(' ');
  const groupScript = detectScriptAndRTL(rawTextAll);

  const items: PositionedWord[] = group.words.map((token, idx) => {
    const isActive = timeSec >= token.start && timeSec <= token.end;
    const isAccent =
      shouldTriggerAccent(token, idx, longestIdx, isActive, typography.accentKeyword) ||
      (isActive && activeCfg.highlightMode === 'accent-font-swap');

    const cleaned = typography.primary.stripPunctuation
      ? token.word.replace(/[.,!?]+$/g, '')
      : token.word;

    const casing = isAccent ? typography.accentKeyword.casing : typography.primary.casing;
    const displayText = applyCasing(cleaned, casing).trim();

    const tokenScript = detectScriptAndRTL(displayText);
    const chosenBaseFont = isAccent
      ? typography.accentKeyword.fontFamily
      : typography.primary.fontFamily;
    const fontFamily = tokenScript.fallbackFamily ?? chosenBaseFont;

    const baseSize = typography.primary.fontSize;
    const fontSize = isAccent ? baseSize * typography.accentKeyword.fontSizeScale : baseSize;

    const measured = options?.measuredWidths?.get(token.id);
    const width =
      measured !== undefined && Number.isFinite(measured) && measured > 0
        ? measured
        : estimateWordWidth(
            displayText,
            fontSize,
            typography.primary.letterSpacing,
            isAccent && !tokenScript.fallbackFamily,
          );

    const scale =
      options?.wordScales?.get(token.id) ??
      defaultActiveWordScale(isActive, token.start, style, timeSec);
    const worstCaseScale = isActive && isScalePopMode ? Math.max(scale, activeCfg.scale) : scale;
    const pillPadX = isActive && activeCfg.pill.enabled ? activeCfg.pill.paddingX * 2 : 0;
    const effectiveWidth = (width + strokePadX) * worstCaseScale + pillPadX;

    return {
      token,
      displayText,
      fontFamily,
      fontSize,
      isActive,
      isAccent,
      isRTL: tokenScript.isRTL,
      script: tokenScript.script,
      lineIndex: 0,
      x: 0,
      y: 0,
      width,
      height: fontSize * 1.1,
      scale,
      effectiveWidth,
      offsetY: isAccent ? typography.accentKeyword.offsetY : 0,
      rotateRad: isAccent ? (typography.accentKeyword.rotateDeg * Math.PI) / 180 : 0,
    };
  });

  const baseSpaceWidth = computeSpaceWidth(
    typography.primary.fontSize,
    wordSpacingMultiplier,
    typography.primary.letterSpacing,
    strokeWidth,
  );
  const lines = splitIntoLines(items, layout, maxSafeWidth, baseSpaceWidth);

  // Side-justified auto-scales each line's fontSize so all lines share a crisp block width
  if (layout.mode === 'side-justified' && lines.length > 0) {
    const targetBlockWidth = Math.min(maxSafeWidth * 0.9, 680);
    for (const line of lines) {
      const lineFontSize = Math.max(typography.primary.fontSize, ...line.map((w) => w.fontSize));
      const gap = computeSpaceWidth(
        lineFontSize,
        wordSpacingMultiplier,
        typography.primary.letterSpacing,
        strokeWidth,
      );
      const sumWidth =
        line.reduce((acc, w) => acc + w.effectiveWidth, 0) + gap * Math.max(0, line.length - 1);
      if (sumWidth > 1) {
        const lineScale = Math.min(1.5, Math.max(0.62, targetBlockWidth / sumWidth));
        for (const w of line) {
          w.fontSize *= lineScale;
          w.width *= lineScale;
          w.height *= lineScale;
          const worstCaseScale =
            w.isActive && isScalePopMode ? Math.max(w.scale, activeCfg.scale) : w.scale;
          const pillPadX = w.isActive && activeCfg.pill.enabled ? activeCfg.pill.paddingX * 2 : 0;
          w.effectiveWidth = (w.width + strokePadX) * worstCaseScale + pillPadX;
        }
      }
    }
  }

  const lineHeights = lines.map((line) =>
    Math.max(typography.primary.fontSize, ...line.map((w) => w.fontSize)) * layout.lineHeight,
  );
  let totalHeight = lineHeights.reduce((acc, h) => acc + h, 0);

  let cursorY = totalHeight / 2;
  let widestLineWidth = 0;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const ordered = groupScript.isRTL ? [...line].reverse() : line;
    const lh = lineHeights[li];
    const lineFontSize = Math.max(typography.primary.fontSize, ...ordered.map((w) => w.fontSize));
    const spaceWidth = computeSpaceWidth(
      lineFontSize,
      wordSpacingMultiplier,
      typography.primary.letterSpacing,
      strokeWidth,
    );
    const lineWidth =
      ordered.reduce((acc, w) => acc + w.effectiveWidth, 0) +
      spaceWidth * Math.max(0, ordered.length - 1);
    const curvedLineWidth = computeCurvedHorizontalSpan(
      lineWidth,
      lineFontSize,
      layout.curveArcDeg,
    );

    let startX = -lineWidth / 2;
    let staggerExtraWidth = 0;
    if (layout.alignment === 'left') startX = -maxSafeWidth / 2;
    if (layout.alignment === 'right') startX = maxSafeWidth / 2 - lineWidth;
    if (layout.alignment === 'center-stagger') {
      const stagger = li % 2 === 0 ? -24 : 24;
      startX = -lineWidth / 2 + stagger;
      staggerExtraWidth = Math.abs(stagger) * 2;
    }

    widestLineWidth = Math.max(widestLineWidth, curvedLineWidth + staggerExtraWidth);

    const lineCenterY = cursorY - lh / 2;
    let cursorX = startX;
    for (const word of ordered) {
      word.lineIndex = li;
      word.x = cursorX + word.effectiveWidth / 2;
      word.y = lineCenterY + word.offsetY;
      cursorX += word.effectiveWidth + spaceWidth;
    }
    cursorY -= lh;
  }

  // Account for vertical sagitta of curved text so bounds clamping stays accurate
  if (Math.abs(layout.curveArcDeg) > 1 && widestLineWidth > 0) {
    const radius = 18000 / Math.max(12, Math.abs(layout.curveArcDeg));
    const halfAngle = Math.min(Math.PI / 2, widestLineWidth / (2 * radius));
    const sagitta = radius * (1 - Math.cos(halfAngle));
    totalHeight += sagitta;
  }

  const fitScale =
    widestLineWidth > maxSafeWidth && widestLineWidth > 0
      ? Math.min(1, maxSafeWidth / widestLineWidth)
      : 1;

  const positionedWords = lines.flat();
  const activeWord = positionedWords.find((w) => w.isActive) ?? null;

  return {
    groupId: group.id,
    groupStart: group.start,
    groupEnd: group.end,
    words: positionedWords,
    activeWord,
    totalWidth: widestLineWidth,
    totalHeight,
    maxSafeWidth,
    fitScale,
    isRTL: groupScript.isRTL,
  };
}
