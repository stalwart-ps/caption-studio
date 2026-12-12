import { invoke } from '@tauri-apps/api/core';
import { CaptionScene } from '@/engine/CaptionScene';
import type { CaptionStylePreset } from '@/types/preset';
import type { WordToken } from '@/types/transcript';
import { getAspectDimensions, type AspectRatio } from '@/utils/format';

export type ExportFormat = 'mp4' | 'mov' | 'srt' | 'vtt' | 'json';
export type MovAlphaCodec = 'prores_ks' | 'png';
export type Mp4EncoderChoice = 'auto' | 'h264_nvenc' | 'hevc_nvenc' | 'libx264';

export interface FfmpegCapabilities {
  available: boolean;
  ffmpegPath: string | null;
  version: string | null;
  h264Nvenc: boolean;
  hevcNvenc: boolean;
  libx264: boolean;
  proresKs: boolean;
  pngMov: boolean;
  recommendedMp4Encoder: string;
}

export interface ExportStartResult {
  encoderUsed: string;
  outputPath: string;
  width: number;
  height: number;
  fps: number;
}

export interface ExportFinishResult {
  outputPath: string;
  framesWritten: number;
}

export interface ExportProgress {
  frameIndex: number;
  totalFrames: number;
  percent: number;
  encoderUsed: string;
  elapsedSec: number;
}

export interface FrameExportParams {
  format: 'mp4' | 'mov';
  outputPath: string;
  sourceVideoPath?: string | null;
  sourceVideoUrl?: string | null;
  aspectRatio: AspectRatio;
  fps: number;
  durationSec: number;
  style: CaptionStylePreset;
  words: WordToken[];
  mp4Encoder?: Mp4EncoderChoice;
  movCodec?: MovAlphaCodec;
  onProgress?: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

function mapBlendMode(mode: CaptionStylePreset['surface']['blendMode']): GlobalCompositeOperation {
  switch (mode) {
    case 'difference':
      return 'difference';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'normal':
    default:
      return 'source-over';
  }
}

function waitForVideoMetadata(video: HTMLVideoElement, timeoutMs = 8000): Promise<void> {
  if (video.readyState >= 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Timed out loading video metadata for export.'));
    }, timeoutMs);
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to load video element for frame export.'));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
  });
}

function seekVideoDeterministic(
  video: HTMLVideoElement,
  targetTimeSec: number,
  timeoutMs = 5000,
): Promise<void> {
  const clamped = Math.max(0, Math.min(targetTimeSec, Math.max(0, (video.duration || targetTimeSec) - 0.001)));
  if (Math.abs(video.currentTime - clamped) < 0.002 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };
    const timer = window.setTimeout(done, timeoutMs);
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = clamped;
  });
}

/**
 * Draws the `<video>` frame onto `ctx` using exact `object-contain` math
 * matching `CenterViewport.tsx` for 1:1 preview-to-export framing parity.
 */
function drawVideoContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  destW: number,
  destH: number,
): void {
  const vw = video.videoWidth || destW;
  const vh = video.videoHeight || destH;
  const srcAspect = vw / vh;
  const dstAspect = destW / destH;

  let drawW = destW;
  let drawH = destH;
  let offsetX = 0;
  let offsetY = 0;

  if (srcAspect > dstAspect) {
    drawW = destW;
    drawH = destW / srcAspect;
    offsetY = (destH - drawH) / 2;
  } else {
    drawH = destH;
    drawW = destH * srcAspect;
    offsetX = (destW - drawW) / 2;
  }

  ctx.fillStyle = '#07080A';
  ctx.fillRect(0, 0, destW, destH);
  ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
}

/**
 * Probes bundled/system FFmpeg and hardware encoders (`h264_nvenc`, `hevc_nvenc`, `libx264`).
 */
export async function probeFfmpeg(): Promise<FfmpegCapabilities> {
  return invoke<FfmpegCapabilities>('probe_ffmpeg_encoders');
}

/**
 * Deterministic frame-by-frame WebGL RGBA exporter.
 *
 * - Reuses `CaptionScene` directly for exact 1:1 preview-to-export parity.
 * - Never accumulates video frames in JS or Rust RAM: reads one RGBA frame at a time
 *   and streams raw bytes directly over Tauri binary IPC into FFmpeg's stdin pipe.
 */
export async function runFrameExport(params: FrameExportParams): Promise<ExportFinishResult> {
  const { width, height } = getAspectDimensions(params.aspectRatio);
  const fps = Math.max(1, Math.min(120, params.fps || 30));
  const totalFrames = Math.max(1, Math.ceil(params.durationSec * fps));
  const isMov = params.format === 'mov';

  // Offscreen WebGL canvas strictly at 1:1 output resolution (pixelRatio = 1)
  const webglCanvas = document.createElement('canvas');
  webglCanvas.width = width;
  webglCanvas.height = height;

  const exportScene = new CaptionScene(
    webglCanvas,
    {
      style: params.style,
      words: params.words,
      aspectRatio: params.aspectRatio,
      currentTime: 0,
      isPlaying: false,
    },
    { pixelRatio: 1 },
  );
  exportScene.resize(width, height);

  // Offscreen 2D compositing canvas & video element (only for burned-in .mp4)
  let compCanvas: HTMLCanvasElement | null = null;
  let compCtx: CanvasRenderingContext2D | null = null;
  let videoEl: HTMLVideoElement | null = null;

  // Single reusable RGBA frame buffer (for transparent .mov readPixels)
  const readPixelsBuffer = isMov ? new Uint8Array(width * height * 4) : null;
  let sessionStarted = false;

  try {
    if (!isMov) {
      compCanvas = document.createElement('canvas');
      compCanvas.width = width;
      compCanvas.height = height;
      compCtx = compCanvas.getContext('2d', { willReadFrequently: true });
      if (!compCtx) {
        throw new Error('Failed to initialize 2D compositing context.');
      }

      if (params.sourceVideoUrl) {
        videoEl = document.createElement('video');
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.preload = 'auto';
        videoEl.src = params.sourceVideoUrl;
        videoEl.load();
        await waitForVideoMetadata(videoEl);
      }
    }

    const startRes = await invoke<ExportStartResult>('start_ffmpeg_export', {
      req: {
        format: params.format,
        movCodec: params.movCodec ?? 'prores_ks',
        mp4Encoder: params.mp4Encoder ?? 'auto',
        outputPath: params.outputPath,
        sourceVideoPath: !isMov ? params.sourceVideoPath ?? null : null,
        width,
        height,
        fps,
        // WebGL gl.readPixels origin is bottom-left; flip inside FFmpeg on the encoder side.
        // 2D canvas getImageData is already top-down.
        vflip: isMov,
      },
    });
    sessionStarted = true;

    const startTimeMs = performance.now();

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (params.signal?.aborted) {
        throw new Error('Export cancelled by user.');
      }

      const t = frameIndex / fps;

      if (isMov) {
        await exportScene.renderFrameForExport(t);
        exportScene.readPixelsRGBA(readPixelsBuffer!);
        await invoke('write_ffmpeg_frame', readPixelsBuffer!);
      } else {
        if (videoEl) {
          await seekVideoDeterministic(videoEl, t);
          drawVideoContain(compCtx!, videoEl, width, height);
        } else {
          compCtx!.fillStyle = '#07080A';
          compCtx!.fillRect(0, 0, width, height);
        }

        await exportScene.renderFrameForExport(t);

        compCtx!.save();
        compCtx!.globalCompositeOperation = mapBlendMode(params.style.surface.blendMode);
        compCtx!.drawImage(exportScene.getCanvas(), 0, 0, width, height);
        compCtx!.restore();

        const imgData = compCtx!.getImageData(0, 0, width, height);
        const rawBytes = new Uint8Array(imgData.data.buffer);
        await invoke('write_ffmpeg_frame', rawBytes);
      }

      const elapsedSec = (performance.now() - startTimeMs) / 1000;
      params.onProgress?.({
        frameIndex: frameIndex + 1,
        totalFrames,
        percent: Math.min(100, Math.round(((frameIndex + 1) / totalFrames) * 100)),
        encoderUsed: startRes.encoderUsed,
        elapsedSec,
      });
    }

    const finished = await invoke<ExportFinishResult>('finish_ffmpeg_export');
    sessionStarted = false;
    return finished;
  } catch (err) {
    if (sessionStarted) {
      await invoke('cancel_ffmpeg_export').catch(() => {});
    }
    throw err;
  } finally {
    exportScene.dispose();
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
    compCanvas = null;
    compCtx = null;
  }
}
