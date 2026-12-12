import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  CheckCircle2,
  Download,
  FileCode2,
  Film,
  Layers,
  Square,
  Subtitles,
  X,
} from 'lucide-react';
import {
  probeFfmpeg,
  runFrameExport,
  type ExportFormat,
  type ExportProgress,
  type FfmpegCapabilities,
  type MovAlphaCodec,
  type Mp4EncoderChoice,
} from '@/engine/FrameExporter';
import { useProjectStore } from '@/store/useProjectStore';
import { useStyleStore } from '@/store/useStyleStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import { formatTimecode, getAspectDimensions } from '@/utils/format';
import { generateSrt, generateVtt } from '@/utils/subtitleExport';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FormatOption {
  id: ExportFormat;
  label: string;
  ext: string;
  detail: string;
  icon: typeof Film;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: 'mp4',
    label: 'Burned-In Video',
    ext: '.mp4',
    detail: 'Captions rendered onto video · 192k AAC',
    icon: Film,
  },
  {
    id: 'mov',
    label: 'Alpha Overlay',
    ext: '.mov',
    detail: 'Transparent captions for NLE compositing',
    icon: Layers,
  },
  {
    id: 'srt',
    label: 'SRT Subtitles',
    ext: '.srt',
    detail: 'Standard timecoded SubRip file',
    icon: Subtitles,
  },
  {
    id: 'vtt',
    label: 'VTT Subtitles',
    ext: '.vtt',
    detail: 'WebVTT caption track',
    icon: Subtitles,
  },
  {
    id: 'json',
    label: 'Style Preset',
    ext: '.json',
    detail: 'Portable v2 CaptionStylePreset file',
    icon: FileCode2,
  },
];

function downloadBrowserBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const media = useProjectStore((s) => s.media);
  const aspectRatio = useProjectStore((s) => s.aspectRatio);
  const duration = useProjectStore((s) => s.duration);
  const fps = useProjectStore((s) => s.fps);

  const activeStyle = useStyleStore((s) => s.activeStyle);
  const exportActivePresetToDisk = useStyleStore((s) => s.exportActivePresetToDisk);
  const words = useTranscriptStore((s) => s.words);

  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [mp4Encoder, setMp4Encoder] = useState<Mp4EncoderChoice>('auto');
  const [movCodec, setMovCodec] = useState<MovAlphaCodec>('prores_ks');
  const [caps, setCaps] = useState<FfmpegCapabilities | null>(null);
  const [probing, setProbing] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (!isTauriRuntime()) {
      setCaps(null);
      return;
    }

    let cancelled = false;
    setProbing(true);
    void probeFfmpeg()
      .then((res) => {
        if (!cancelled) setCaps(res);
      })
      .catch((err) => {
        if (!cancelled) setErrorMessage(`FFmpeg probe failed: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setProbing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const dims = getAspectDimensions(aspectRatio);
  const effectiveFps = Math.max(1, Math.round(fps || 30));
  const totalFrames = Math.max(1, Math.ceil(duration * effectiveFps));
  const baseName = media?.fileName
    ? media.fileName.replace(/\.[^.]+$/, '')
    : 'caption-studio-export';

  const handleClose = () => {
    if (isExporting) return;
    onClose();
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleExport = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    // 1. Portable .json style preset
    if (format === 'json') {
      await exportActivePresetToDisk();
      setStatusMessage(`Exported preset "${activeStyle.name}.json"`);
      return;
    }

    // 2. Subtitle files (.srt / .vtt)
    if (format === 'srt' || format === 'vtt') {
      const content =
        format === 'srt' ? generateSrt(words, activeStyle) : generateVtt(words, activeStyle);

      if (!isTauriRuntime()) {
        downloadBrowserBlob(
          `${baseName}.${format}`,
          content,
          format === 'srt' ? 'application/x-subrip' : 'text/vtt',
        );
        setStatusMessage(`Downloaded ${baseName}.${format}`);
        return;
      }

      try {
        const targetPath = await invoke<string | null>('pick_export_path', {
          suggestedName: baseName,
          extension: format,
          filterLabel: format === 'srt' ? 'SRT Subtitles' : 'WebVTT Subtitles',
        });
        if (!targetPath) return;
        await invoke('write_export_text_file', { path: targetPath, content });
        setStatusMessage(`Saved ${targetPath}`);
      } catch (err) {
        setErrorMessage(`Subtitle export failed: ${String(err)}`);
      }
      return;
    }

    // 3. Video exports (.mp4 / .mov) require Tauri desktop + FFmpeg pipe
    if (!isTauriRuntime()) {
      setErrorMessage('Video export requires the Tauri desktop shell with FFmpeg.');
      return;
    }

    if (!caps?.available) {
      setErrorMessage('FFmpeg executable not found. Bundle ffmpeg.exe or add it to PATH.');
      return;
    }

    try {
      const ext = format === 'mov' ? 'mov' : 'mp4';
      const suggested = format === 'mov' ? `${baseName}-captions-alpha` : `${baseName}-captioned`;
      const targetPath = await invoke<string | null>('pick_export_path', {
        suggestedName: suggested,
        extension: ext,
        filterLabel: format === 'mov' ? 'QuickTime Alpha Overlay' : 'MP4 Video',
      });
      if (!targetPath) return;

      const controller = new AbortController();
      abortRef.current = controller;
      setIsExporting(true);
      setProgress({
        frameIndex: 0,
        totalFrames,
        percent: 0,
        encoderUsed:
          format === 'mov'
            ? movCodec
            : mp4Encoder === 'auto'
              ? caps.recommendedMp4Encoder
              : mp4Encoder,
        elapsedSec: 0,
      });

      const result = await runFrameExport({
        format,
        outputPath: targetPath,
        sourceVideoPath: media?.path ?? null,
        sourceVideoUrl: media?.srcUrl ?? null,
        aspectRatio,
        fps: effectiveFps,
        durationSec: duration,
        style: activeStyle,
        words,
        mp4Encoder,
        movCodec,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });

      setStatusMessage(
        `Exported ${result.framesWritten} frames to ${result.outputPath}`,
      );
    } catch (err) {
      const msg = String(err);
      if (msg.toLowerCase().includes('cancelled')) {
        setStatusMessage('Export cancelled.');
      } else {
        setErrorMessage(msg);
      }
    } finally {
      abortRef.current = null;
      setIsExporting(false);
    }
  };

  const activeEncoderBadge = caps?.available
    ? caps.h264Nvenc
      ? 'NVENC Ready'
      : 'libx264 CPU'
    : probing
      ? 'Probing…'
      : isTauriRuntime()
        ? 'FFmpeg Missing'
        : 'Desktop Only';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[460px] rounded-[6px] border border-hairline bg-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex h-[40px] items-center justify-between border-b border-hairline px-3">
          <div className="flex items-center gap-2">
            <Download className="h-3.5 w-3.5 text-accent" />
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-primary">
              Export
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex h-[22px] items-center gap-1.5 rounded-[4px] border border-hairline bg-canvas px-2">
              <span
                className={[
                  'h-[6px] w-[6px] rounded-full',
                  caps?.h264Nvenc
                    ? 'bg-status-ready'
                    : caps?.available
                      ? 'bg-accent'
                      : 'bg-text-muted',
                ].join(' ')}
              />
              <span className="tabular-nums-mono text-[10px] text-text-secondary">
                {activeEncoderBadge}
              </span>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isExporting}
              className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary disabled:opacity-40"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Format List */}
        <div className="space-y-1 p-2.5">
          {FORMAT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = format === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isExporting}
                onClick={() => {
                  setFormat(opt.id);
                  setErrorMessage(null);
                  setStatusMessage(null);
                }}
                className={[
                  'flex w-full items-center justify-between rounded-[4px] border px-2.5 py-2 text-left transition-colors duration-100 disabled:opacity-60',
                  selected
                    ? 'border-accent bg-accent/10'
                    : 'border-hairline bg-control hover:border-border-active hover:bg-control-hover',
                ].join(' ')}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={[
                      'h-3.5 w-3.5 shrink-0',
                      selected ? 'text-accent' : 'text-text-secondary',
                    ].join(' ')}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-text-primary">
                        {opt.label}
                      </span>
                      <span className="tabular-nums-mono rounded-[3px] border border-hairline bg-canvas px-1 py-0 text-[10px] text-text-muted">
                        {opt.ext}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-text-secondary">{opt.detail}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Encoder / Spec Section for Video Exports */}
        {(format === 'mp4' || format === 'mov') && (
          <div className="space-y-2 border-t border-hairline bg-canvas px-3 py-2.5">
            <div className="grid grid-cols-[42%_58%] items-center text-[12px]">
              <span className="text-text-secondary">Output</span>
              <span className="tabular-nums-mono text-right text-[11px] text-text-primary">
                {dims.width}×{dims.height} · {effectiveFps}fps · {formatTimecode(duration)}
              </span>
            </div>

            {format === 'mp4' ? (
              <div className="grid grid-cols-[42%_58%] items-center text-[12px]">
                <span className="text-text-secondary">Encoder</span>
                <select
                  value={mp4Encoder}
                  disabled={isExporting}
                  onChange={(e) => setMp4Encoder(e.target.value as Mp4EncoderChoice)}
                  className="h-[26px] w-full rounded-[4px] border border-hairline bg-control px-2 text-[11px] font-medium text-text-primary outline-none focus:border-accent"
                >
                  <option value="auto">
                    Auto ({caps?.recommendedMp4Encoder ?? 'libx264'})
                  </option>
                  <option value="h264_nvenc" disabled={!caps?.h264Nvenc}>
                    h264_nvenc {caps?.h264Nvenc ? '(Hardware)' : '(Unavailable)'}
                  </option>
                  <option value="hevc_nvenc" disabled={!caps?.hevcNvenc}>
                    hevc_nvenc {caps?.hevcNvenc ? '(Hardware)' : '(Unavailable)'}
                  </option>
                  <option value="libx264">libx264 (CPU Fallback)</option>
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-[42%_58%] items-center text-[12px]">
                <span className="text-text-secondary">Alpha Codec</span>
                <select
                  value={movCodec}
                  disabled={isExporting}
                  onChange={(e) => setMovCodec(e.target.value as MovAlphaCodec)}
                  className="h-[26px] w-full rounded-[4px] border border-hairline bg-control px-2 text-[11px] font-medium text-text-primary outline-none focus:border-accent"
                >
                  <option value="prores_ks">ProRes 4444 (yuva444p10le)</option>
                  <option value="png">PNG Alpha (rgba)</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-[42%_58%] items-center text-[12px]">
              <span className="text-text-secondary">Audio</span>
              <span className="tabular-nums-mono text-right text-[11px] text-text-muted">
                {format === 'mov'
                  ? 'None (transparent overlay)'
                  : media?.path
                    ? 'Original muxed · AAC 192k'
                    : 'Silent (no video loaded)'}
              </span>
            </div>
          </div>
        )}

        {/* Active Progress */}
        {isExporting && progress && (
          <div className="border-t border-hairline bg-canvas px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="tabular-nums-mono text-text-secondary">
                Frame {progress.frameIndex}/{progress.totalFrames} · {progress.encoderUsed}
              </span>
              <span className="tabular-nums-mono text-accent">
                {progress.percent}% · {progress.elapsedSec.toFixed(1)}s
              </span>
            </div>
            <div className="h-[4px] w-full overflow-hidden rounded-[2px] bg-control">
              <div
                className="h-full bg-accent transition-[width] duration-100"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Status / Error */}
        {(errorMessage || statusMessage) && !isExporting && (
          <div
            className={[
              'flex items-start gap-1.5 border-t border-hairline px-3 py-2 text-[11px]',
              errorMessage
                ? 'bg-status-danger/10 text-status-danger'
                : 'bg-canvas text-text-secondary',
            ].join(' ')}
          >
            {!errorMessage && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-ready" />}
            <span className="break-all">{errorMessage ?? statusMessage}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-hairline px-3 py-2.5">
          <span className="tabular-nums-mono text-[10px] text-text-muted">
            {format === 'mp4' || format === 'mov'
              ? `${totalFrames} frames · Zero-buffer pipe`
              : format === 'json'
                ? `Preset: ${activeStyle.name}`
                : `${words.length} word tokens`}
          </span>

          <div className="flex items-center gap-1.5">
            {isExporting ? (
              <button
                type="button"
                onClick={handleCancel}
                className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-status-danger/50 bg-status-danger/10 px-3 text-[12px] font-medium text-status-danger transition-colors duration-100 hover:bg-status-danger/20"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>Cancel</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex h-[26px] items-center rounded-[4px] border border-hairline bg-control px-2.5 text-[12px] font-medium text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="flex h-[26px] items-center gap-1.5 rounded-[4px] bg-accent px-3 text-[12px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover"
                >
                  <Download className="h-3.5 w-3.5 stroke-[2.2]" />
                  <span>
                    Export {format.toUpperCase()}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
