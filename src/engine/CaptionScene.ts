import * as THREE from 'three';
import type { CaptionStylePreset } from '@/types/preset';
import type { WordToken } from '@/types/transcript';
import type { AspectRatio } from '@/utils/format';
import {
  computeCaptionLayout,
  findActiveGroupAtTime,
  getStageDimensions,
  groupTranscriptWords,
  REF_HEIGHT,
  type WordGroup,
} from '@/engine/LayoutEngine';
import {
  computeSlidingPillRect,
  computeSparkleParticles,
  evaluateActiveWordScale,
  evaluateEntrance,
} from '@/engine/AnimationCurves';
import { TextMeshBuilder } from '@/engine/TextMeshBuilder';

/**
 * Clamps a caption group's world X/Y center so its scaled and 3D-rotated bounding
 * box stays within `[-stageWidth * 0.45, +stageWidth * 0.45]` horizontally and
 * `[-540 * 0.90, +540 * 0.90]` vertically.
 */
function clampPositionToStageBounds(
  rawX: number,
  rawY: number,
  totalWidth: number,
  totalHeight: number,
  fitScale: number,
  rotation: THREE.Euler,
  stageWidth: number,
): { x: number; y: number } {
  const halfW = (Math.max(0, totalWidth) * fitScale) / 2;
  const halfH = (Math.max(0, totalHeight) * fitScale) / 2;

  const rotMat = new THREE.Matrix4().makeRotationFromEuler(rotation);
  const corners = [
    new THREE.Vector3(-halfW, -halfH, 0),
    new THREE.Vector3(halfW, -halfH, 0),
    new THREE.Vector3(halfW, halfH, 0),
    new THREE.Vector3(-halfW, halfH, 0),
  ];

  let extentX = 0;
  let extentY = 0;
  for (const c of corners) {
    c.applyMatrix4(rotMat);
    extentX = Math.max(extentX, Math.abs(c.x));
    extentY = Math.max(extentY, Math.abs(c.y));
  }

  const boundX = stageWidth * 0.45;
  const boundY = (REF_HEIGHT / 2) * 0.90; // 540 * 0.90 = 486

  const minX = -boundX + extentX;
  const maxX = boundX - extentX;
  const minY = -boundY + extentY;
  const maxY = boundY - extentY;

  const x = minX <= maxX ? Math.max(minX, Math.min(maxX, rawX)) : 0;
  const y = minY <= maxY ? Math.max(minY, Math.min(maxY, rawY)) : 0;

  return { x, y };
}

export interface CaptionSceneState {
  style: CaptionStylePreset;
  words: WordToken[];
  aspectRatio: AspectRatio;
  currentTime: number;
  isPlaying: boolean;
}

export interface CaptionSceneOptions {
  pixelRatio?: number;
}

const DEPTH_COMPOSITE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const DEPTH_BG_FRAG = /* glsl */ `
  uniform sampler2D uVideo;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(uVideo, vUv).rgb, 1.0);
  }
`;

const DEPTH_FG_FRAG = /* glsl */ `
  uniform sampler2D uVideo;
  uniform sampler2D uMatte;
  varying vec2 vUv;
  void main() {
    vec4 vid = texture2D(uVideo, vUv);
    float alpha = smoothstep(0.08, 0.92, texture2D(uMatte, vUv).r);
    gl_FragColor = vec4(vid.rgb, alpha);
  }
`;

/**
 * Lazy on-demand Three.js WebGL Caption Scene.
 *
 * Strictly enforces:
 * - Zero idle requestAnimationFrame loop when video playback is paused (0% idle GPU).
 * - Renders only on playback ticks, timeline scrubs, window resizes, or style/transcript edits.
 * - Normalized 1080p reference coordinate space so presets look identical across 9:16, 16:9, and 1:1.
 * - Optional depth-layered compositing sandwiching WebGL captions between background video
 *   and a cached MODNet foreground speaker alpha matte when `compositing.behindSubject === true`.
 */
export class CaptionScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private orthoCamera: THREE.OrthographicCamera;
  private perspCamera: THREE.PerspectiveCamera;
  private rootRig: THREE.Group;
  private pillGroup: THREE.Group;
  private textGroup: THREE.Group;
  private sparkleGroup: THREE.Group;
  private meshBuilder: TextMeshBuilder;

  // Depth-layered compositing pass (background video -> captions -> foreground speaker matte)
  private bgScene: THREE.Scene;
  private fgScene: THREE.Scene;
  private compositeCamera: THREE.OrthographicCamera;
  private compositeQuadGeo: THREE.PlaneGeometry;
  private bgMaterial: THREE.ShaderMaterial;
  private fgMaterial: THREE.ShaderMaterial;
  private videoSourceEl: HTMLVideoElement | null = null;
  private matteSourceEl: HTMLVideoElement | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private matteTexture: THREE.VideoTexture | null = null;

  private state: CaptionSceneState;
  private groups: WordGroup[] = [];
  private rafId: number | null = null;
  private needsRebuild = true;
  private lastLayoutKey = '';
  private lastMetricsKey = '';
  private measuredWidths = new Map<string, number>();
  private disposed = false;
  private pendingAsyncCallbacks = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialState: CaptionSceneState,
    options?: CaptionSceneOptions,
  ) {
    this.state = initialState;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(options?.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();

    // Directional + ambient lighting for true beveled 3D extruded glyphs
    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    const keyLight = new THREE.DirectionalLight(0xfff6d6, 1.35);
    keyLight.position.set(220, 320, 500);
    const rimLight = new THREE.DirectionalLight(0xf59e0b, 0.55);
    rimLight.position.set(-280, -160, 260);
    this.scene.add(ambient, keyLight, rimLight);

    const ref = getStageDimensions(initialState.aspectRatio);
    this.orthoCamera = new THREE.OrthographicCamera(
      -ref.width / 2,
      ref.width / 2,
      ref.height / 2,
      -ref.height / 2,
      -2000,
      2000,
    );
    this.orthoCamera.position.set(0, 0, 1000);

    this.perspCamera = new THREE.PerspectiveCamera(45, ref.width / ref.height, 10, 6000);
    this.perspCamera.position.set(0, 0, 1400);

    this.rootRig = new THREE.Group();
    this.pillGroup = new THREE.Group();
    this.textGroup = new THREE.Group();
    this.sparkleGroup = new THREE.Group();
    this.rootRig.add(this.pillGroup, this.textGroup, this.sparkleGroup);
    this.scene.add(this.rootRig);

    // Initialize fullscreen quads for behind-subject depth compositing
    this.compositeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.compositeQuadGeo = new THREE.PlaneGeometry(2, 2);

    this.bgMaterial = new THREE.ShaderMaterial({
      uniforms: { uVideo: { value: null } },
      vertexShader: DEPTH_COMPOSITE_VERT,
      fragmentShader: DEPTH_BG_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.bgScene = new THREE.Scene();
    this.bgScene.add(new THREE.Mesh(this.compositeQuadGeo, this.bgMaterial));

    this.fgMaterial = new THREE.ShaderMaterial({
      uniforms: { uVideo: { value: null }, uMatte: { value: null } },
      vertexShader: DEPTH_COMPOSITE_VERT,
      fragmentShader: DEPTH_FG_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.fgScene = new THREE.Scene();
    this.fgScene.add(new THREE.Mesh(this.compositeQuadGeo, this.fgMaterial));

    this.meshBuilder = new TextMeshBuilder();
    this.groups = groupTranscriptWords(initialState.words, initialState.style.layout);

    this.updateCameraFrustum();
    this.requestRender();
  }

  /**
   * Attaches live or cached video + MODNet alpha matte elements for
   * depth-layered behind-subject compositing. Pass null to disable.
   */
  setDepthCompositeSources(
    videoEl: HTMLVideoElement | null,
    matteEl: HTMLVideoElement | null,
  ): void {
    if (this.disposed) return;

    if (videoEl !== this.videoSourceEl) {
      this.videoTexture?.dispose();
      this.videoTexture = null;
      this.videoSourceEl = videoEl;
      if (videoEl) {
        const tex = new THREE.VideoTexture(videoEl);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        this.videoTexture = tex;
      }
      this.bgMaterial.uniforms.uVideo.value = this.videoTexture;
      this.fgMaterial.uniforms.uVideo.value = this.videoTexture;
    }

    if (matteEl !== this.matteSourceEl) {
      this.matteTexture?.dispose();
      this.matteTexture = null;
      this.matteSourceEl = matteEl;
      if (matteEl) {
        const tex = new THREE.VideoTexture(matteEl);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        this.matteTexture = tex;
      }
      this.fgMaterial.uniforms.uMatte.value = this.matteTexture;
    }

    this.requestRender();
  }

  private hasActiveDepthComposite(): boolean {
    if (!this.state.style.compositing.behindSubject) return false;
    if (!this.videoSourceEl || !this.matteSourceEl) return false;
    if (!this.videoTexture || !this.matteTexture) return false;
    return this.videoSourceEl.readyState >= 2 && this.matteSourceEl.readyState >= 2;
  }

  private updateCameraFrustum(): void {
    const ref = getStageDimensions(this.state.aspectRatio);
    this.orthoCamera.left = -ref.width / 2;
    this.orthoCamera.right = ref.width / 2;
    this.orthoCamera.top = ref.height / 2;
    this.orthoCamera.bottom = -ref.height / 2;
    this.orthoCamera.updateProjectionMatrix();

    const fov = Math.max(20, Math.min(85, this.state.style.layout.perspective3D.fov || 45));
    this.perspCamera.fov = fov;
    this.perspCamera.aspect = ref.width / ref.height;
    // Distance so 1 reference unit matches ortho projection at z = 0
    const dist = (ref.height / 2) / Math.tan(((fov * Math.PI) / 180) / 2);
    this.perspCamera.position.set(0, 0, dist);
    this.perspCamera.updateProjectionMatrix();
  }

  resize(widthPx: number, heightPx: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(widthPx));
    const h = Math.max(1, Math.floor(heightPx));
    this.renderer.setSize(w, h, false);
    this.updateCameraFrustum();
    this.requestRender();
  }

  setState(partial: Partial<CaptionSceneState>): void {
    if (this.disposed) return;

    const wordsChanged = partial.words !== undefined && partial.words !== this.state.words;
    const styleChanged = partial.style !== undefined && partial.style !== this.state.style;
    const aspectChanged =
      partial.aspectRatio !== undefined && partial.aspectRatio !== this.state.aspectRatio;

    this.state = { ...this.state, ...partial };

    if (wordsChanged || styleChanged) {
      this.groups = groupTranscriptWords(this.state.words, this.state.style.layout);
      this.needsRebuild = true;
    }

    if (aspectChanged || styleChanged) {
      this.updateCameraFrustum();
    }

    // Trigger exactly one on-demand render frame (never spawns an infinite idle loop)
    this.requestRender();
  }

  /**
   * Schedules a single coalesced animation frame.
   * When paused, no subsequent frames are queued once this frame paints.
   */
  requestRender(): void {
    if (this.disposed || this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.renderFrame(this.state.currentTime);
    });
  }

  /**
   * Deterministically renders a single caption frame at `timeSec`.
   * Reused directly by Phase 4's FrameExporter for 1:1 preview-to-export parity.
   */
  renderFrame(timeSec: number): void {
    if (this.disposed) return;
    const { style, aspectRatio } = this.state;
    const ref = getStageDimensions(aspectRatio);

    const activeGroup = findActiveGroupAtTime(this.groups, timeSec);
    if (!activeGroup) {
      this.renderer.clear();
      return;
    }

    const metricsKey = `${activeGroup.id}|${style.id}|${style.typography.primary.fontFamily}|${style.typography.primary.fontWeight}|${style.typography.primary.fontSize}|${style.typography.primary.letterSpacing}|${style.typography.primary.italic}|${style.typography.primary.casing}|${style.typography.primary.stripPunctuation}|${style.typography.accentKeyword.enabled}|${style.typography.accentKeyword.fontFamily}|${style.typography.accentKeyword.fontSizeScale}|${style.surface.extrusion3D.enabled}`;
    if (metricsKey !== this.lastMetricsKey) {
      this.lastMetricsKey = metricsKey;
      this.measuredWidths.clear();
    }

    // Compute per-word animated scale factors before layout so active-word scale-pop
    // smoothly pushes adjacent words outward instead of overlapping.
    const wordScales = new Map<string, number>();
    for (const token of activeGroup.words) {
      const isActive = timeSec >= token.start && timeSec <= token.end;
      const tempWord = { isActive, token } as Parameters<typeof evaluateActiveWordScale>[0];
      wordScales.set(token.id, evaluateActiveWordScale(tempWord, style, timeSec));
    }

    let layout = computeCaptionLayout(activeGroup, style, timeSec, ref.width, {
      measuredWidths: this.measuredWidths,
      wordScales,
    });
    const entrance = evaluateEntrance(style.animation, Math.max(0, timeSec - activeGroup.start));
    const p3d = style.layout.perspective3D;

    // Rebuild meshes when group, active word, or style changed
    const layoutKey = `${activeGroup.id}|${layout.activeWord?.token.id ?? 'none'}|${style.id}|${style.surface.fillType}|${style.surface.extrusion3D.enabled}|${style.layout.curveArcDeg}|${style.typography.primary.fontFamily}|${style.typography.primary.fontSize}|${style.typography.primary.letterSpacing}|${style.typography.primary.wordSpacing ?? 1.0}|${style.typography.primary.casing}|${style.surface.colors.join(',')}|${style.surface.stroke.width}|${style.surface.glow.enabled}|${style.surface.glitchRGB.enabled}|${style.activeWord.highlightMode}|${style.activeWord.scale}|${style.activeWord.pill.enabled}|${style.activeWord.pill.paddingX}|${style.layout.mode}|${style.layout.alignment}|${this.needsRebuild}`;

    if (layoutKey !== this.lastLayoutKey) {
      this.lastLayoutKey = layoutKey;
      this.needsRebuild = false;

      this.meshBuilder.disposeGroupChildren(this.textGroup);
      let measuredAnySync = false;
      for (const word of layout.words) {
        const node = this.meshBuilder.buildWordGroup({
          word,
          style,
          timeSec,
          opacity: entrance.opacity,
          activeScale: word.scale,
          onAsyncFontReady: (tokenId, measuredWidth) => {
            if (measuredWidth !== null && Number.isFinite(measuredWidth) && measuredWidth > 0) {
              const prev = this.measuredWidths.get(tokenId);
              if (prev === undefined || Math.abs(prev - measuredWidth) > 0.5) {
                this.measuredWidths.set(tokenId, measuredWidth);
              }
            }
            this.pendingAsyncCallbacks += 1;
            this.requestRender();
          },
        });
        const syncWidth = this.meshBuilder.measureWordWidth(node);
        if (syncWidth !== null && syncWidth > 0) {
          const prev = this.measuredWidths.get(word.token.id);
          if (prev === undefined || Math.abs(prev - syncWidth) > 0.5) {
            this.measuredWidths.set(word.token.id, syncWidth);
            measuredAnySync = true;
          }
        }
        this.textGroup.add(node);
      }

      if (measuredAnySync) {
        layout = computeCaptionLayout(activeGroup, style, timeSec, ref.width, {
          measuredWidths: this.measuredWidths,
          wordScales,
        });
      }
    }

    // Apply auto-fit scale + entrance animation + perspective3D rotation, then clamp
    // the group's world X/Y center so its bounding box stays within stage safe bounds.
    this.rootRig.scale.set(
      entrance.scaleX * layout.fitScale,
      entrance.scaleY * layout.fitScale,
      1,
    );

    if (p3d.enabled) {
      this.rootRig.rotation.set(
        (p3d.rotateX * Math.PI) / 180 + entrance.rotateXRad,
        (p3d.rotateY * Math.PI) / 180,
        (p3d.rotateZ * Math.PI) / 180,
      );
    } else {
      this.rootRig.rotation.set(entrance.rotateXRad, 0, 0);
    }

    const rawPosX = style.layout.position.x * ref.width;
    const rawPosY = -style.layout.position.y * ref.height + entrance.offsetY;
    const clampedPos = clampPositionToStageBounds(
      rawPosX,
      rawPosY,
      layout.totalWidth,
      layout.totalHeight,
      layout.fitScale,
      this.rootRig.rotation,
      ref.width,
    );
    this.rootRig.position.set(clampedPos.x, clampedPos.y, 0);

    // Keep word positions & active scale synchronized every frame so scale-pop animations
    // and async Troika blockBounds measurements smoothly push adjacent words outward.
    const wordById = new Map(layout.words.map((w) => [w.token.id, w]));
    for (const child of this.textGroup.children) {
      const tokenId = child.userData.tokenId as string | undefined;
      if (!tokenId) continue;
      const w = wordById.get(tokenId);
      if (!w) continue;
      child.position.set(w.x, w.y, 0);
      child.scale.set(w.scale, w.scale, 1);
    }

    // Update sliding highlight pill geometry (smoothly glides between words)
    this.updateHighlightPill(layout, style, timeSec, entrance.opacity);

    // Update procedural sparkle glint particles for luxury presets
    this.updateSparkles(layout, style, timeSec, entrance.opacity);

    this.renderer.clear();
    const depthCompositeActive = this.hasActiveDepthComposite();
    if (depthCompositeActive && this.videoTexture && this.matteTexture) {
      this.videoTexture.needsUpdate = true;
      this.matteTexture.needsUpdate = true;
      // Layer 1: Background video frame
      this.renderer.render(this.bgScene, this.compositeCamera);
      this.renderer.clearDepth();
    }

    // Layer 2: WebGL caption layer
    const activeCamera =
      p3d.enabled || Math.abs(p3d.rotateX) > 0.1 || Math.abs(p3d.rotateY) > 0.1
        ? this.perspCamera
        : this.orthoCamera;

    this.renderer.render(this.scene, activeCamera);

    // Layer 3: Foreground speaker alpha matte (occludes captions behind the speaker)
    if (depthCompositeActive) {
      this.renderer.clearDepth();
      this.renderer.render(this.fgScene, this.compositeCamera);
    }
  }

  private updateHighlightPill(
    layout: ReturnType<typeof computeCaptionLayout>,
    style: CaptionStylePreset,
    timeSec: number,
    opacity: number,
  ): void {
    while (this.pillGroup.children.length > 0) {
      const child = this.pillGroup.children[0];
      this.pillGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) child.material.dispose();
      }
    }

    const rect = computeSlidingPillRect(layout, style, timeSec);
    if (!rect) return;

    const w = Math.max(8, rect.width);
    const h = Math.max(8, rect.height);
    const r = Math.min(rect.borderRadius * 2.2, w / 2, h / 2);

    const shape = new THREE.Shape();
    const x0 = -w / 2;
    const y0 = -h / 2;
    shape.moveTo(x0 + r, y0);
    shape.lineTo(x0 + w - r, y0);
    shape.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    shape.lineTo(x0 + w, y0 + h - r);
    shape.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    shape.lineTo(x0 + r, y0 + h);
    shape.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    shape.lineTo(x0, y0 + r);
    shape.quadraticCurveTo(x0, y0, x0 + r, y0);

    const geom = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(style.activeWord.pill.color || '#F59E0B'),
      transparent: true,
      opacity: opacity * 0.96,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(rect.x, rect.y, -4);
    this.pillGroup.add(mesh);
  }

  private updateSparkles(
    layout: ReturnType<typeof computeCaptionLayout>,
    style: CaptionStylePreset,
    timeSec: number,
    opacity: number,
  ): void {
    while (this.sparkleGroup.children.length > 0) {
      const child = this.sparkleGroup.children[0];
      this.sparkleGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) child.material.dispose();
      }
    }

    if (!style.animation.sparkleParticles) return;

    const sparkles = computeSparkleParticles(layout.totalWidth, layout.totalHeight, timeSec, 6);
    for (const s of sparkles) {
      if (s.alpha < 0.05) continue;
      // Crisp 4-point diamond star glint
      const shape = new THREE.Shape();
      const rOuter = s.size;
      const rInner = s.size * 0.22;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? rOuter : rInner;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      shape.closePath();

      const geom = new THREE.ShapeGeometry(shape);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF6D6'),
        transparent: true,
        opacity: s.alpha * opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(s.x, s.y, 8);
      mesh.rotation.z = s.rotationRad;
      this.sparkleGroup.add(mesh);
    }
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Deterministic export render helper that settles any async Troika SDF/font
   * worker syncs before returning so exported frames match the live preview 1:1.
   */
  async renderFrameForExport(timeSec: number): Promise<void> {
    if (this.disposed) return;
    this.pendingAsyncCallbacks = 0;
    this.renderFrame(timeSec);

    // Wait for Troika SDF workers to finish syncing text meshes (up to 4 ticks)
    for (let i = 0; i < 4; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 16));
      if (this.pendingAsyncCallbacks > 0) {
        this.pendingAsyncCallbacks = 0;
        this.renderFrame(timeSec);
      } else {
        break;
      }
    }
    this.renderer.getContext().finish();
  }

  /**
   * Reads raw RGBA pixels from the WebGL framebuffer directly into `target`
   * without allocating per-frame arrays. Note: WebGL origin is bottom-left;
   * pass `vflip: true` to FFmpeg to flip vertically on the encoder side.
   */
  readPixelsRGBA(target: Uint8Array): void {
    const gl = this.renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    if (target.byteLength < width * height * 4) {
      throw new Error(`Pixel buffer too small: need ${width * height * 4}, got ${target.byteLength}`);
    }
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, target);
  }

  getReferenceHeight(): number {
    return REF_HEIGHT;
  }

  getCachedGlyphCount(): number {
    return this.meshBuilder.cachedGlyphCount;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.meshBuilder.disposeGroupChildren(this.textGroup);
    this.meshBuilder.dispose();
    this.videoTexture?.dispose();
    this.matteTexture?.dispose();
    this.compositeQuadGeo.dispose();
    this.bgMaterial.dispose();
    this.fgMaterial.dispose();
    this.renderer.dispose();
  }
}
