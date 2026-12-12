import { useEffect, useRef } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  X,
} from 'lucide-react';
import { CaptionScene } from '@/engine/CaptionScene';
import { useModelStore } from '@/store/useModelStore';
import { useProjectStore } from '@/store/useProjectStore';
import { useStyleStore } from '@/store/useStyleStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import { clamp, formatTimecode, getAspectDimensions } from '@/utils/format';
import { pickLocalVideo } from '@/utils/mediaPicker';

const isTauriRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

interface CenterViewportProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  onTogglePlay: () => void;
  onStepFrame: (direction: -1 | 1) => void;
  onSeek: (time: number) => void;
}

export function CenterViewport({
  videoRef,
  onTogglePlay,
  onStepFrame,
  onSeek,
}: CenterViewportProps) {
  const media = useProjectStore((s) => s.media);
  const missingVideoPath = useProjectStore((s) => s.missingVideoPath);
  const aspectRatio = useProjectStore((s) => s.aspectRatio);
  const showSafeZones = useProjectStore((s) => s.showSafeZones);
  const isPlaying = useProjectStore((s) => s.isPlaying);
  const duration = useProjectStore((s) => s.duration);
  const setMedia = useProjectStore((s) => s.setMedia);
  const relinkVideo = useProjectStore((s) => s.relinkVideo);
  const updateMediaMetadata = useProjectStore((s) => s.updateMediaMetadata);

  const style = useStyleStore((s) => s.activeStyle);
  const updateStyle = useStyleStore((s) => s.updateStyle);
  const mattePath = useModelStore((s) => (media?.path ? s.mattePaths[media.path] : undefined));
  const segmentVideo = useModelStore((s) => s.segmentVideo);
  const segmentationStatus = useProjectStore((s) => s.segmentationStatus);
  const segmentationError = useProjectStore((s) => s.segmentationError);
  const clearSegmentationError = useProjectStore((s) => s.clearSegmentationError);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matteVideoRef = useRef<HTMLVideoElement>(null);
  const sceneRef = useRef<CaptionScene | null>(null);
  const timecodeRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  // Trigger on-demand MODNet segmentation only when behindSubject is enabled and idle
  useEffect(() => {
    if (!style.compositing.behindSubject || !media?.path || mattePath) return;
    if (segmentationStatus === 'error' || segmentationStatus === 'running' || segmentationStatus === 'ready') {
      return;
    }
    if (!isTauriRuntime() || useModelStore.getState().activeJob) return;
    void segmentVideo(media.path);
  }, [style.compositing.behindSubject, media?.path, mattePath, segmentationStatus, segmentVideo]);

  // Attach/detach depth composite video + matte sources in CaptionScene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (style.compositing.behindSubject && media?.path && mattePath) {
      scene.setDepthCompositeSources(videoRef.current, matteVideoRef.current);
    } else {
      scene.setDepthCompositeSources(null, null);
    }
  }, [style.compositing.behindSubject, media?.path, mattePath, videoRef]);

  // Mount lazy on-demand Three.js WebGL CaptionScene (0% idle GPU when paused)
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const proj = useProjectStore.getState();
    const st = useStyleStore.getState();
    const tr = useTranscriptStore.getState();

    const captionScene = new CaptionScene(canvas, {
      style: st.activeStyle,
      words: tr.words,
      aspectRatio: proj.aspectRatio,
      currentTime: proj.currentTime,
      isPlaying: proj.isPlaying,
    });
    sceneRef.current = captionScene;

    const rect = stage.getBoundingClientRect();
    captionScene.resize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      captionScene.resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(stage);

    const syncTimecode = (t: number, total: number) => {
      if (timecodeRef.current) {
        timecodeRef.current.textContent = `${formatTimecode(t)} / ${formatTimecode(total)}`;
      }
    };
    syncTimecode(proj.currentTime, proj.duration);

    // Transient Zustand subscriptions: zero React re-renders during playback
    const unsubProject = useProjectStore.subscribe((state) => {
      syncTimecode(state.currentTime, state.duration);
      const mv = matteVideoRef.current;
      if (mv && mv.readyState >= 1 && Math.abs(mv.currentTime - state.currentTime) > 0.04) {
        mv.currentTime = state.currentTime;
      }
      captionScene.setState({
        currentTime: state.currentTime,
        aspectRatio: state.aspectRatio,
        isPlaying: state.isPlaying,
      });
    });

    const unsubStyle = useStyleStore.subscribe((state) => {
      captionScene.setState({ style: state.activeStyle });
    });

    const unsubTranscript = useTranscriptStore.subscribe((state) => {
      captionScene.setState({ words: state.words });
    });

    return () => {
      unsubProject();
      unsubStyle();
      unsubTranscript();
      observer.disconnect();
      captionScene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const aspectDims = getAspectDimensions(aspectRatio);
  const isVertical = aspectRatio === '9:16';

  const handleImport = async () => {
    const next = await pickLocalVideo();
    if (next) setMedia(next);
  };

  const handleRelinkVideo = async () => {
    const next = await pickLocalVideo();
    if (next) relinkVideo(next);
  };

  const handleCaptionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: style.layout.position.x,
      origY: style.layout.position.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCaptionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - dragRef.current.startY) / Math.max(1, rect.height);
    updateStyle((d) => {
      d.layout.position.x = Number(clamp(dragRef.current!.origX + dx, -0.45, 0.45).toFixed(2));
      d.layout.position.y = Number(clamp(dragRef.current!.origY + dy, -0.45, 0.45).toFixed(2));
      return d;
    });
  };

  const handleCaptionPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const stageStyle: React.CSSProperties = {
    aspectRatio: `${aspectDims.width} / ${aspectDims.height}`,
    maxHeight: '100%',
    maxWidth: '100%',
  };

  return (
    <section className="flex min-h-0 flex-[72] flex-col bg-canvas">
      {/* Compact Inline Relink Video Banner */}
      {missingVideoPath && (
        <div className="flex h-[32px] shrink-0 items-center justify-between gap-2 border-b border-accent/40 bg-accent/10 px-3">
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-accent">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="shrink-0 font-medium">Source video missing:</span>
            <span className="tabular-nums-mono truncate text-text-primary" title={missingVideoPath}>
              {missingVideoPath}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRelinkVideo()}
            className="flex h-[22px] shrink-0 items-center gap-1.5 rounded-[4px] bg-accent px-2.5 text-[11px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover"
          >
            <FolderOpen className="h-3 w-3" />
            <span>Relink Video</span>
          </button>
        </div>
      )}

      {/* Compact Inline Segmentation Error Banner */}
      {segmentationStatus === 'error' && segmentationError && (
        <div className="flex min-h-[32px] shrink-0 items-center justify-between gap-2 border-b border-status-danger/40 bg-status-danger/10 px-3 py-1">
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-status-danger">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="shrink-0 font-medium">Segmentation failed:</span>
            <span
              className="tabular-nums-mono truncate text-text-primary"
              title={segmentationError}
            >
              {segmentationError}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {media?.path && (
              <button
                type="button"
                onClick={() => void segmentVideo(media.path, true)}
                className="flex h-[22px] shrink-0 items-center gap-1 rounded-[4px] border border-status-danger/50 bg-control px-2 text-[11px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
              >
                <RotateCcw className="h-3 w-3 text-status-danger" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={clearSegmentationError}
              title="Dismiss error"
              className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Stage Canvas */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        <div
          ref={stageRef}
          style={stageStyle}
          className="relative flex h-full items-center justify-center overflow-hidden border border-hairline bg-[#07080A]"
        >
          {media ? (
            <video
              ref={videoRef}
              src={media.srcUrl}
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                updateMediaMetadata({
                  width: v.videoWidth,
                  height: v.videoHeight,
                  duration: v.duration,
                });
              }}
              onEnded={(e) => {
                const v = e.currentTarget;
                const proj = useProjectStore.getState();
                proj.setCurrentTime(Number.isFinite(v.duration) ? v.duration : proj.duration);
                proj.setIsPlaying(false);
              }}
              onClick={onTogglePlay}
              className="h-full w-full cursor-pointer object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <span className="text-[12px] font-medium text-text-secondary">
                No video loaded
              </span>
              <span className="tabular-nums-mono text-[11px] text-text-muted">
                {aspectRatio} stage
              </span>
              <button
                type="button"
                onClick={handleImport}
                className="mt-1 flex h-[28px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-3 text-[12px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
              >
                <FolderOpen className="h-3.5 w-3.5 text-text-secondary" />
                <span>Import Video</span>
              </button>
            </div>
          )}

          {/* Hidden Cached MODNet Foreground Alpha Matte Video */}
          {media && mattePath && style.compositing.behindSubject && (
            <video
              ref={matteVideoRef}
              src={isTauriRuntime() ? convertFileSrc(mattePath) : mattePath}
              muted
              playsInline
              preload="auto"
              onLoadedData={() => {
                sceneRef.current?.setDepthCompositeSources(
                  videoRef.current,
                  matteVideoRef.current,
                );
              }}
              className="pointer-events-none hidden"
            />
          )}

          {/* Transparent Three.js WebGL Caption Overlay */}
          <canvas
            ref={canvasRef}
            style={{
              mixBlendMode:
                style.surface.blendMode === 'difference'
                  ? 'difference'
                  : style.surface.blendMode === 'screen'
                    ? 'screen'
                    : style.surface.blendMode === 'overlay'
                      ? 'overlay'
                      : 'normal',
            }}
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          />

          {/* Draggable Caption Position Gizmo */}
          <div
            onPointerDown={handleCaptionPointerDown}
            onPointerMove={handleCaptionPointerMove}
            onPointerUp={handleCaptionPointerUp}
            style={{
              left: `${(0.5 + style.layout.position.x) * 100}%`,
              top: `${(0.5 + style.layout.position.y) * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute z-30 h-[56px] w-[72%] cursor-move rounded-[4px] border border-transparent transition-colors duration-100 hover:border-accent/55"
            title="Drag to reposition caption"
          />

          {/* Toggleable Safe-Zone Guides (TikTok / Reels / Shorts) */}
          {showSafeZones && (
            <div className="pointer-events-none absolute inset-0 z-10">
              {isVertical ? (
                <>
                  {/* Top status/search margin */}
                  <div className="absolute left-0 right-0 top-0 h-[10%] border-b border-dashed border-[rgba(255,255,255,0.22)]" />
                  {/* Bottom caption/audio bar margin */}
                  <div className="absolute bottom-0 left-0 right-0 h-[20%] border-t border-dashed border-[rgba(255,255,255,0.22)]" />
                  {/* Right action icons column */}
                  <div className="absolute bottom-[20%] right-0 top-[35%] w-[15%] border-l border-dashed border-[rgba(255,255,255,0.22)]" />
                  <span className="tabular-nums-mono absolute left-2 top-1.5 text-[9px] uppercase tracking-wider text-[rgba(255,255,255,0.35)]">
                    Safe Zone · 9:16
                  </span>
                </>
              ) : (
                <div className="absolute inset-[8%] border border-dashed border-[rgba(255,255,255,0.22)]">
                  <span className="tabular-nums-mono absolute left-1.5 top-1 text-[9px] uppercase tracking-wider text-[rgba(255,255,255,0.35)]">
                    Title Safe · {aspectRatio}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar (36px fixed height) */}
      <div className="flex h-[36px] shrink-0 items-center justify-between border-t border-b border-hairline bg-panel px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
          >
            <SkipBack className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            title="Step Back 1 Frame (Left Arrow)"
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title="Play / Pause (Space)"
            className="flex h-[24px] w-[28px] items-center justify-center rounded-[4px] border border-accent/60 bg-accent/15 text-accent transition-colors duration-100 hover:bg-accent/25"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(1)}
            title="Step Forward 1 Frame (Right Arrow)"
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <span
          ref={timecodeRef}
          className="tabular-nums-mono text-[12px] font-medium text-text-primary"
        >
          {formatTimecode(0)} / {formatTimecode(duration)}
        </span>

        <div className="tabular-nums-mono text-[11px] text-text-muted">
          Space · ←/→ Frame Step
        </div>
      </div>
    </section>
  );
}
