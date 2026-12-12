import * as THREE from 'three';
import type * as opentype from 'opentype.js';
import { Text as TroikaText } from 'troika-three-text';
import type { CaptionStylePreset } from '@/types/preset';
import type { PositionedWord } from '@/engine/LayoutEngine';
import { fontRegistry } from '@/engine/FontRegistry';
import {
  createExtrusionSideMaterial,
  createGlitchChannelMaterial,
  createGlowLayerMaterial,
  createSurfaceShaderMaterial,
  evaluateNeonFlicker,
} from '@/engine/Shaders';

const MAX_GLYPH_CACHE = 256;

/**
 * Simple bounded LRU cache for THREE.ExtrudeGeometry glyphs (max 256 entries)
 * so word transitions and scrubbing never rebuild unchanged 3D geometry.
 */
class GlyphGeometryLRU {
  private map = new Map<string, THREE.ExtrudeGeometry>();

  constructor(private readonly maxEntries = MAX_GLYPH_CACHE) {}

  get(key: string): THREE.ExtrudeGeometry | undefined {
    const existing = this.map.get(key);
    if (!existing) return undefined;
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, existing);
    return existing;
  }

  set(key: string, geometry: THREE.ExtrudeGeometry): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.map.get(oldestKey);
        oldest?.dispose();
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, geometry);
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    for (const geom of this.map.values()) {
      geom.dispose();
    }
    this.map.clear();
  }
}

export interface WordBuildContext {
  word: PositionedWord;
  style: CaptionStylePreset;
  timeSec: number;
  opacity: number;
  activeScale: number;
  onAsyncFontReady?: (tokenId: string, measuredWidth: number | null) => void;
}

/**
 * Builds both 2D/curved Troika SDF caption meshes and true beveled 3D
 * opentype.js + THREE.ExtrudeGeometry meshes with a 256-glyph LRU cache.
 */
export class TextMeshBuilder {
  private glyphCache = new GlyphGeometryLRU(MAX_GLYPH_CACHE);
  private sharedExtrusionSideMat: THREE.MeshStandardMaterial | null = null;

  get cachedGlyphCount(): number {
    return this.glyphCache.size;
  }

  /**
   * Builds a Three.js Group representing a single positioned word token.
   */
  buildWordGroup(ctx: WordBuildContext): THREE.Group {
    const { word, style, timeSec, opacity, activeScale, onAsyncFontReady } = ctx;
    const group = new THREE.Group();
    group.name = `word-${word.token.id}`;
    group.userData.tokenId = word.token.id;
    group.position.set(word.x, word.y, 0);
    group.rotation.z = word.rotateRad;
    group.scale.set(activeScale, activeScale, 1);

    const { surface, activeWord } = style;
    const isWireframe = surface.fillType === 'hollow-wireframe';
    const isPillActive = word.isActive && activeWord.pill.enabled;
    const isColorFlip =
      word.isActive &&
      (activeWord.highlightMode === 'color-flip' || activeWord.highlightMode === 'glow-pulse');

    const primaryFillHex = isPillActive
      ? '#0B0C0E'
      : isColorFlip
        ? activeWord.fillColor
        : (surface.colors[0] ?? '#F3F4F6');

    // Attempt true 3D beveled extrusion when enabled and opentype font binary is available
    if (surface.extrusion3D.enabled && !isWireframe && word.script === 'latin') {
      const otFont = fontRegistry.getParsedOpentypeFont(word.fontFamily);
      if (otFont) {
        const extruded = this.buildExtrudedWord(otFont, word, style, timeSec, opacity, primaryFillHex);
        group.add(extruded);
        const box = new THREE.Box3().setFromObject(extruded);
        const measured = box.max.x - box.min.x;
        if (Number.isFinite(measured) && measured > 0) {
          group.userData.measuredWidth = measured;
        }
        return group;
      }
      // Trigger lazy background load if a URL is registered
      void fontRegistry.loadOpentypeFont(word.fontFamily, () =>
        onAsyncFontReady?.(word.token.id, null),
      );
    }

    // Standard & Curved SDF Path (troika-three-text)
    // Also provides crisp layered 3D depth fallback when extrusion3D is on without an .otf/.ttf binary
    this.buildTroikaWord(group, word, style, timeSec, opacity, primaryFillHex, isWireframe, onAsyncFontReady);
    return group;
  }

  private buildExtrudedWord(
    font: opentype.Font,
    word: PositionedWord,
    style: CaptionStylePreset,
    timeSec: number,
    opacity: number,
    primaryFillHex: string,
  ): THREE.Group {
    const { surface, typography } = style;
    const container = new THREE.Group();
    const depth = Math.max(1, surface.extrusion3D.depth);
    const bevel = Math.max(0, surface.extrusion3D.bevelSize);
    const fontSize = word.fontSize;
    const letterSpacingPx = typography.primary.letterSpacing * fontSize;

    const glyphs = Array.from(word.displayText.trim());
    const advances: number[] = [];
    let totalAdvance = 0;

    for (let i = 0; i < glyphs.length; i++) {
      const glyph = font.charToGlyph(glyphs[i]);
      const adv = ((glyph.advanceWidth ?? font.unitsPerEm * 0.5) / font.unitsPerEm) * fontSize;
      advances.push(adv);
      totalAdvance += adv + (i < glyphs.length - 1 ? letterSpacingPx : 0);
    }

    const useShaderFace =
      surface.fillType === 'linear-gradient' ||
      surface.fillType === 'metallic-chrome' ||
      surface.glossSweep.enabled;

    const faceMaterial = useShaderFace
      ? createSurfaceShaderMaterial(
          surface,
          timeSec,
          opacity,
          {
            minX: -totalAdvance * 0.5,
            minY: -fontSize * 0.5,
            maxX: totalAdvance * 0.5,
            maxY: fontSize * 0.5,
          },
          primaryFillHex,
        )
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(primaryFillHex),
          metalness: 0.15,
          roughness: 0.35,
          transparent: opacity < 1,
          opacity,
        });

    const sideMaterial = createExtrusionSideMaterial(surface.extrusion3D.sideColor, opacity);
    this.sharedExtrusionSideMat = sideMaterial;

    let cursorX = -totalAdvance / 2;
    const baselineY = -fontSize * 0.35;

    for (let i = 0; i < glyphs.length; i++) {
      const ch = glyphs[i];
      if (ch !== ' ') {
        const key = `${word.fontFamily}|${ch}|${Math.round(fontSize)}|${depth.toFixed(1)}|${bevel.toFixed(1)}`;
        let geom: THREE.ExtrudeGeometry | null | undefined = this.glyphCache.get(key);
        if (!geom) {
          geom = this.createGlyphExtrudeGeometry(font, ch, fontSize, depth, bevel);
          if (geom) {
            this.glyphCache.set(key, geom);
          }
        }
        if (geom) {
          const mesh = new THREE.Mesh(geom, [faceMaterial, sideMaterial]);
          mesh.position.set(cursorX, baselineY, -depth * 0.5);
          mesh.userData.sharedGeometry = true; // Never dispose cached LRU geometry on frame clear
          container.add(mesh);
        }
      }
      cursorX += advances[i] + letterSpacingPx;
    }

    return container;
  }

  private createGlyphExtrudeGeometry(
    font: opentype.Font,
    char: string,
    fontSize: number,
    depth: number,
    bevelSize: number,
  ): THREE.ExtrudeGeometry | null {
    const path = font.getPath(char, 0, 0, fontSize);
    const shapePath = new THREE.ShapePath();
    shapePath.color.set(0xffffff);

    for (const cmd of path.commands) {
      switch (cmd.type) {
        case 'M':
          shapePath.moveTo(cmd.x, -cmd.y);
          break;
        case 'L':
          shapePath.lineTo(cmd.x, -cmd.y);
          break;
        case 'Q':
          shapePath.quadraticCurveTo(cmd.x1, -cmd.y1, cmd.x, -cmd.y);
          break;
        case 'C':
          shapePath.bezierCurveTo(cmd.x1, -cmd.y1, cmd.x2, -cmd.y2, cmd.x, -cmd.y);
          break;
        case 'Z':
          shapePath.currentPath?.closePath();
          break;
      }
    }

    const shapes = shapePath.toShapes();
    if (shapes.length === 0) return null;

    return new THREE.ExtrudeGeometry(shapes, {
      depth,
      bevelEnabled: bevelSize > 0.05,
      bevelThickness: bevelSize,
      bevelSize: bevelSize * 0.75,
      bevelSegments: 2,
      curveSegments: 6,
    });
  }

  private createTroikaNode(
    word: PositionedWord,
    style: CaptionStylePreset,
    curveRadius: number,
  ): TroikaText {
    const text = new TroikaText();
    text.text = word.displayText.trim();
    text.fontSize = word.fontSize;
    text.fontWeight = style.typography.primary.fontWeight;
    text.fontStyle = style.typography.primary.italic || word.isAccent ? 'italic' : 'normal';
    text.letterSpacing = style.typography.primary.letterSpacing;
    text.anchorX = 'center';
    text.anchorY = 'middle';
    text.direction = word.isRTL ? 'rtl' : 'ltr';
    text.curveRadius = curveRadius;
    text.textAlign = 'center';

    const fontUrl = fontRegistry.resolveTroikaFontUrl(word.fontFamily);
    if (fontUrl) {
      text.font = fontUrl;
    }

    return text;
  }

  private readTroikaBlockWidth(node: TroikaText): number | null {
    const bounds = node.textRenderInfo?.blockBounds;
    if (!bounds || bounds.length < 4) return null;
    const width = bounds[2] - bounds[0];
    return Number.isFinite(width) && width > 0 ? width : null;
  }

  /**
   * Returns the accurate unscaled rendered width of a built word group
   * (ExtrudeGeometry Box3 width or Troika SDF textRenderInfo.blockBounds).
   */
  measureWordWidth(group: THREE.Group): number | null {
    const stored = group.userData.measuredWidth as number | undefined;
    if (typeof stored === 'number' && Number.isFinite(stored) && stored > 0) {
      return stored;
    }
    const primary = group.userData.primaryTroika as TroikaText | undefined;
    if (primary) {
      const w = this.readTroikaBlockWidth(primary);
      if (w !== null) {
        group.userData.measuredWidth = w;
        return w;
      }
    }
    return null;
  }

  private buildTroikaWord(
    group: THREE.Group,
    word: PositionedWord,
    style: CaptionStylePreset,
    timeSec: number,
    opacity: number,
    primaryFillHex: string,
    isWireframe: boolean,
    onAsyncFontReady?: (tokenId: string, measuredWidth: number | null) => void,
  ): void {
    const { surface, layout } = style;
    const notifySync = (measuredWidth: number | null = null) => {
      onAsyncFontReady?.(word.token.id, measuredWidth);
    };
    // Map curveArcDeg (-180..180) to Troika cylindrical curveRadius (0 = flat)
    const curveRadius =
      Math.abs(layout.curveArcDeg) > 1
        ? (Math.sign(layout.curveArcDeg) * 18000) / Math.max(12, Math.abs(layout.curveArcDeg))
        : 0;

    const flickerMul = evaluateNeonFlicker(timeSec, surface.glow.flicker);

    // 1. Layered 3D Extrusion Fallback (when extrusion3D.enabled is true without loaded binary)
    if (surface.extrusion3D.enabled && !isWireframe) {
      const layers = Math.min(8, Math.max(3, Math.round(surface.extrusion3D.depth / 2.2)));
      const rad = (surface.extrusion3D.lightAngleDeg * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = -Math.sin(rad);

      for (let i = layers; i >= 1; i--) {
        const back = this.createTroikaNode(word, style, curveRadius);
        back.color = surface.extrusion3D.sideColor || '#1E2128';
        back.fillOpacity = opacity;
        back.outlineWidth = surface.stroke.width * 0.45;
        back.outlineColor = surface.extrusion3D.sideColor || '#1E2128';
        back.position.set(dx * i * 1.4, dy * i * 1.4, -i * 1.8);
        back.sync(() => notifySync(null));
        group.add(back);
      }
    }

    // 2. Dual-Pass Neon Outer Glow Halo
    if (surface.glow.enabled && surface.glow.blur > 0) {
      const outerHalo = this.createTroikaNode(word, style, curveRadius);
      outerHalo.material = createGlowLayerMaterial(surface.glow.color, 0.28 * opacity * flickerMul);
      outerHalo.outlineWidth = Math.max(4, surface.glow.blur * 0.45);
      outerHalo.outlineBlur = Math.max(6, surface.glow.blur * 0.85);
      outerHalo.outlineColor = surface.glow.color;
      outerHalo.outlineOpacity = 0.45 * opacity * flickerMul;
      outerHalo.fillOpacity = 0;
      outerHalo.position.set(0, 0, -2.5);
      outerHalo.sync(() => notifySync(null));
      group.add(outerHalo);

      const innerGlow = this.createTroikaNode(word, style, curveRadius);
      innerGlow.material = createGlowLayerMaterial(surface.glow.color, 0.42 * opacity * flickerMul);
      innerGlow.outlineWidth = Math.max(2, surface.glow.blur * 0.2);
      innerGlow.outlineBlur = Math.max(3, surface.glow.blur * 0.35);
      innerGlow.outlineColor = surface.glow.color;
      innerGlow.outlineOpacity = 0.65 * opacity * flickerMul;
      innerGlow.fillOpacity = 0;
      innerGlow.position.set(0, 0, -1.5);
      innerGlow.sync(() => notifySync(null));
      group.add(innerGlow);
    }

    // 3. Soft Drop Shadow Pass (when shadow.blur > 0 and no heavy extrusion)
    if (!surface.extrusion3D.enabled && surface.shadow.blur > 0 && surface.shadow.color) {
      const shadowNode = this.createTroikaNode(word, style, curveRadius);
      shadowNode.color = '#000000';
      shadowNode.fillOpacity = 0.42 * opacity;
      shadowNode.outlineWidth = surface.shadow.blur * 0.14;
      shadowNode.outlineBlur = surface.shadow.blur * 0.5;
      shadowNode.outlineColor = '#000000';
      shadowNode.outlineOpacity = 0.35 * opacity;
      shadowNode.position.set(surface.shadow.offsetX, -surface.shadow.offsetY, -3.5);
      shadowNode.sync(() => notifySync(null));
      group.add(shadowNode);
    }

    // 4. RGB Chromatic Glitch Offset Clones
    if (surface.glitchRGB.enabled && surface.glitchRGB.offsetPx > 0) {
      const offset = surface.glitchRGB.offsetPx * (1 + 0.35 * Math.sin(timeSec * 31));
      const redPass = this.createTroikaNode(word, style, curveRadius);
      redPass.material = createGlitchChannelMaterial('#FF2A55', 0.72 * opacity);
      redPass.position.set(-offset, 0.5, -0.8);
      redPass.sync(() => notifySync(null));
      group.add(redPass);

      const cyanPass = this.createTroikaNode(word, style, curveRadius);
      cyanPass.material = createGlitchChannelMaterial('#00E5FF', 0.72 * opacity);
      cyanPass.position.set(offset, -0.5, -0.7);
      cyanPass.sync(() => notifySync(null));
      group.add(cyanPass);
    }

    // 5. Primary Foreground Glyph Mesh
    const main = this.createTroikaNode(word, style, curveRadius);
    main.userData.isPrimaryText = true;
    group.userData.primaryTroika = main;

    const needsGradientShader =
      !isWireframe &&
      (surface.fillType === 'linear-gradient' ||
        surface.fillType === 'metallic-chrome' ||
        surface.glossSweep.enabled);

    if (needsGradientShader) {
      // Custom shader for multi-stop metallic gradients & animated gloss sweep
      main.color = primaryFillHex;
      main.fillOpacity = opacity * flickerMul;
      // Modulate sheen tint dynamically on Troika SDF material using time-driven gloss
      const stops = surface.colors;
      if (stops.length > 0 && surface.fillType === 'metallic-chrome') {
        const sweep = ((timeSec * Math.max(0.2, surface.glossSweep.speed * 0.5)) % 1.0);
        const cA = new THREE.Color(stops[0] ?? '#FFF6D6');
        const cB = new THREE.Color(stops[1] ?? stops[0] ?? '#D4AF37');
        const sheen = surface.glossSweep.enabled
          ? Math.exp(-Math.pow((sweep - 0.5) * 4.5, 2)) * surface.glossSweep.intensity
          : 0;
        const blended = cA.clone().lerp(cB, 0.35).lerp(new THREE.Color('#FFFFFF'), Math.min(0.65, sheen * 0.6));
        main.color = `#${blended.getHexString()}`;
      } else if (stops.length >= 2) {
        const cA = new THREE.Color(stops[0]);
        const cB = new THREE.Color(stops[1]);
        main.color = `#${cA.lerp(cB, 0.25).getHexString()}`;
      }
    } else {
      main.color = primaryFillHex;
      main.fillOpacity = isWireframe ? 0 : opacity * flickerMul;
    }

    if (isWireframe) {
      main.strokeWidth = Math.max(1.2, surface.stroke.width * 0.65);
      main.strokeColor = surface.stroke.color || primaryFillHex;
      main.strokeOpacity = opacity;
    } else if (surface.stroke.width > 0) {
      main.outlineWidth = surface.stroke.width * 0.55;
      main.outlineColor = surface.stroke.color || '#0B0C0E';
      main.outlineOpacity = opacity;
    }

    main.position.set(0, 0, 0);
    main.sync(() => {
      const measured = this.readTroikaBlockWidth(main);
      if (measured !== null) {
        group.userData.measuredWidth = measured;
      }
      notifySync(measured);
    });
    group.add(main);
  }

  disposeGroupChildren(container: THREE.Group): void {
    while (container.children.length > 0) {
      const child = container.children[0];
      container.remove(child);
      child.traverse((obj) => {
        if (obj instanceof TroikaText) {
          obj.dispose();
        } else if (obj instanceof THREE.Mesh) {
          if (!obj.userData.sharedGeometry && obj.geometry) {
            obj.geometry.dispose();
          }
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (m !== this.sharedExtrusionSideMat) m.dispose();
            });
          } else if (obj.material && obj.material !== this.sharedExtrusionSideMat) {
            obj.material.dispose();
          }
        }
      });
    }
  }

  dispose(): void {
    this.glyphCache.clear();
    this.sharedExtrusionSideMat?.dispose();
    this.sharedExtrusionSideMat = null;
  }
}
