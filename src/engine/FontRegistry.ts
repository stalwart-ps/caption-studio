import { convertFileSrc } from '@tauri-apps/api/core';
import * as opentype from 'opentype.js';

export type ScriptKind = 'latin' | 'devanagari' | 'arabic' | 'cjk';

export interface FontCatalogEntry {
  family: string;
  category: 'display' | 'sans' | 'serif' | 'script' | 'mono' | 'fallback' | 'custom';
  /** Optional relative URL under /assets/fonts/ when bundled locally. */
  url?: string;
  /** True when user imported into %APPDATA%/CaptionStudio/fonts/. */
  isCustom?: boolean;
  /** Original disk path for custom fonts. */
  diskPath?: string;
  /** CSS fallback stack for DOM preview cards & FontFace registration. */
  cssFallback: string;
  /** Script coverage hint. */
  script?: ScriptKind;
}

export interface CustomFontPayload {
  family: string;
  fileName: string;
  path: string;
  format: string;
}

/**
 * Bundled font manifest per spec.md Section 6.
 * When local .ttf/.otf/.woff2 binaries exist in `assets/fonts/`, both
 * troika-three-text and opentype.js load them directly offline.
 * When a file is not yet placed in `assets/fonts/`, Troika gracefully
 * uses its built-in SDF default font so the viewport never crashes.
 */
export const BUNDLED_FONTS: FontCatalogEntry[] = [
  { family: 'Inter', category: 'sans', cssFallback: 'Inter, sans-serif' },
  { family: 'Montserrat', category: 'display', cssFallback: 'Montserrat, Inter, sans-serif' },
  { family: 'Anton', category: 'display', cssFallback: 'Anton, "Arial Black", sans-serif' },
  { family: 'Bebas Neue', category: 'display', cssFallback: '"Bebas Neue", "Arial Narrow", sans-serif' },
  { family: 'Space Grotesk', category: 'sans', cssFallback: '"Space Grotesk", Inter, sans-serif' },
  { family: 'Cinzel', category: 'serif', cssFallback: 'Cinzel, Georgia, serif' },
  { family: 'Playfair Display', category: 'serif', cssFallback: '"Playfair Display", Georgia, serif' },
  { family: 'Georgia', category: 'serif', cssFallback: 'Georgia, serif' },
  { family: 'JetBrains Mono', category: 'mono', cssFallback: '"JetBrains Mono", monospace' },
  { family: 'Caveat', category: 'script', cssFallback: 'Caveat, "Brush Script MT", cursive' },
  { family: 'Great Vibes', category: 'script', cssFallback: '"Great Vibes", "Brush Script MT", cursive' },
  { family: 'Alex Brush', category: 'script', cssFallback: '"Alex Brush", "Brush Script MT", cursive' },
  { family: 'Pacifico', category: 'script', cssFallback: 'Pacifico, "Brush Script MT", cursive' },
  {
    family: 'Noto Sans Devanagari',
    category: 'fallback',
    script: 'devanagari',
    cssFallback: '"Noto Sans Devanagari", sans-serif',
  },
  {
    family: 'Noto Naskh Arabic',
    category: 'fallback',
    script: 'arabic',
    cssFallback: '"Noto Naskh Arabic", serif',
  },
  {
    family: 'Noto Sans CJK',
    category: 'fallback',
    script: 'cjk',
    cssFallback: '"Noto Sans CJK SC", "Noto Sans JP", sans-serif',
  },
];

const DEVANAGARI_RE = /[\u0900-\u097F\uA8E0-\uA8FF]/;
const ARABIC_RTL_RE = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CJK_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/;

export interface ScriptDetection {
  script: ScriptKind;
  isRTL: boolean;
  fallbackFamily: string | null;
}

/**
 * Inspects a caption string for non-Latin scripts and returns the
 * corresponding Noto fallback family and RTL layout direction.
 */
export function detectScriptAndRTL(text: string): ScriptDetection {
  if (ARABIC_RTL_RE.test(text)) {
    return {
      script: 'arabic',
      isRTL: true,
      fallbackFamily: 'Noto Naskh Arabic',
    };
  }
  if (DEVANAGARI_RE.test(text)) {
    return {
      script: 'devanagari',
      isRTL: false,
      fallbackFamily: 'Noto Sans Devanagari',
    };
  }
  if (CJK_RE.test(text)) {
    return {
      script: 'cjk',
      isRTL: false,
      fallbackFamily: 'Noto Sans CJK',
    };
  }
  return {
    script: 'latin',
    isRTL: false,
    fallbackFamily: null,
  };
}

class FontRegistryService {
  private entries = new Map<string, FontCatalogEntry>();
  private parsedOpentype = new Map<string, opentype.Font | null>();
  private pendingOpentype = new Map<string, Promise<opentype.Font | null>>();
  private registeredFontFaces = new Set<string>();

  constructor() {
    for (const font of BUNDLED_FONTS) {
      this.entries.set(font.family.toLowerCase(), font);
    }
  }

  getAllFonts(): FontCatalogEntry[] {
    return Array.from(this.entries.values());
  }

  getEntry(family: string): FontCatalogEntry | undefined {
    return this.entries.get(family.trim().toLowerCase());
  }

  /**
   * Returns a resolved font URL suitable for troika-three-text `font` prop,
   * or `undefined` to let Troika use its built-in SDF fallback.
   */
  resolveTroikaFontUrl(family: string): string | undefined {
    const entry = this.getEntry(family);
    if (!entry?.url) return undefined;
    return entry.url;
  }

  /**
   * Registers a user-imported font from %APPDATA%/CaptionStudio/fonts/ into
   * both the browser FontFace API (for DOM previews) and our Troika/opentype registry.
   */
  registerCustomFont(info: CustomFontPayload): FontCatalogEntry {
    const url = convertFileSrc(info.path);
    const entry: FontCatalogEntry = {
      family: info.family,
      category: 'custom',
      url,
      isCustom: true,
      diskPath: info.path,
      cssFallback: `"${info.family}", Inter, sans-serif`,
    };
    this.entries.set(info.family.toLowerCase(), entry);

    if (typeof FontFace !== 'undefined' && !this.registeredFontFaces.has(entry.family)) {
      this.registeredFontFaces.add(entry.family);
      const face = new FontFace(entry.family, `url("${url}")`);
      face
        .load()
        .then((loaded) => {
          document.fonts.add(loaded);
        })
        .catch(() => {
          this.registeredFontFaces.delete(entry.family);
        });
    }

    return entry;
  }

  /**
   * Lazily parses a font URL with opentype.js for true 3D ExtrudeGeometry glyphs.
   * Returns null immediately if no binary URL is configured for the family.
   */
  getParsedOpentypeFont(family: string): opentype.Font | null {
    const key = family.trim().toLowerCase();
    return this.parsedOpentype.get(key) ?? null;
  }

  loadOpentypeFont(family: string, onReady?: () => void): Promise<opentype.Font | null> {
    const key = family.trim().toLowerCase();
    if (this.parsedOpentype.has(key)) {
      return Promise.resolve(this.parsedOpentype.get(key) ?? null);
    }
    const existing = this.pendingOpentype.get(key);
    if (existing) return existing;

    const entry = this.getEntry(family);
    if (!entry?.url || entry.url.endsWith('.woff2')) {
      // opentype.js parses .ttf / .otf / .woff cleanly (woff2 requires external decompressor)
      this.parsedOpentype.set(key, null);
      return Promise.resolve(null);
    }

    const promise = fetch(entry.url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const font = opentype.parse(buf);
        this.parsedOpentype.set(key, font);
        this.pendingOpentype.delete(key);
        onReady?.();
        return font;
      })
      .catch(() => {
        this.parsedOpentype.set(key, null);
        this.pendingOpentype.delete(key);
        return null;
      });

    this.pendingOpentype.set(key, promise);
    return promise;
  }
}

export const fontRegistry = new FontRegistryService();
