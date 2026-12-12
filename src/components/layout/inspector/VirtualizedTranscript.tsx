import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Merge, Sparkles, Square, Subtitles } from 'lucide-react';
import { useModelStore } from '@/store/useModelStore';
import { useProjectStore } from '@/store/useProjectStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import { formatShortTime } from '@/utils/format';
import { pickLocalVideo } from '@/utils/mediaPicker';

const ROW_HEIGHT = 36;
const OVERSCAN = 6;

interface VirtualizedTranscriptProps {
  onSeek: (time: number) => void;
}

export function VirtualizedTranscript({ onSeek }: VirtualizedTranscriptProps) {
  const words = useTranscriptStore((s) => s.words);
  const selectedWordId = useTranscriptStore((s) => s.selectedWordId);
  const selectWord = useTranscriptStore((s) => s.selectWord);
  const updateWordText = useTranscriptStore((s) => s.updateWordText);
  const splitLineAfter = useTranscriptStore((s) => s.splitLineAfter);
  const mergeWithNext = useTranscriptStore((s) => s.mergeWithNext);
  const toggleKeywordAccent = useTranscriptStore((s) => s.toggleKeywordAccent);

  const media = useProjectStore((s) => s.media);
  const setMedia = useProjectStore((s) => s.setMedia);

  const activeJob = useModelStore((s) => s.activeJob);
  const lastError = useModelStore((s) => s.lastError);
  const transcribeVideo = useModelStore((s) => s.transcribeVideo);
  const cancelWorker = useModelStore((s) => s.cancelWorker);
  const isTranscribing = activeJob?.jobType === 'transcribe';

  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(400);
  const [activeId, setActiveId] = useState<string | null>(null);

  const handleGenerate = async () => {
    let videoPath = media?.path;
    if (!videoPath) {
      const picked = await pickLocalVideo();
      if (!picked) return;
      setMedia(picked);
      videoPath = picked.path;
    }
    await transcribeVideo(videoPath, 'auto');
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Transient subscription for active word highlight without re-rendering full app
  useEffect(() => {
    const unsub = useProjectStore.subscribe((state) => {
      const t = state.currentTime;
      const list = useTranscriptStore.getState().words;
      const found = list.find((w) => t >= w.start && t <= w.end);
      setActiveId((prev) => {
        const next = found?.id ?? null;
        return prev === next ? prev : next;
      });
    });
    return unsub;
  }, []);

  const totalHeight = words.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    words.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN,
  );
  const visibleWords = words.slice(startIndex, endIndex);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[32px] shrink-0 items-center justify-between gap-2 border-b border-hairline px-2.5 text-[11px] text-text-muted">
        <span className="tabular-nums-mono">{words.length} words</span>
        {isTranscribing ? (
          <button
            type="button"
            onClick={() => void cancelWorker()}
            className="flex h-[22px] items-center gap-1 rounded-[4px] border border-status-danger/50 bg-status-danger/10 px-2 text-[10px] font-medium text-status-danger transition-colors duration-100 hover:bg-status-danger/20"
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            <span className="tabular-nums-mono">{activeJob.progress}%</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={Boolean(activeJob)}
            className="flex h-[22px] items-center gap-1 rounded-[4px] bg-accent px-2 text-[10px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Subtitles className="h-3 w-3" />
            <span>{words.length > 0 ? 'Re-transcribe' : 'Generate Captions'}</span>
          </button>
        )}
      </div>

      {isTranscribing && (
        <div className="shrink-0 border-b border-hairline bg-canvas px-2.5 py-2">
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="truncate text-text-secondary">{activeJob.message}</span>
            <span className="tabular-nums-mono ml-2 text-accent">{activeJob.progress}%</span>
          </div>
          <div className="h-[3px] w-full overflow-hidden rounded-[2px] bg-control">
            <div
              className="h-full bg-accent transition-[width] duration-100"
              style={{ width: `${activeJob.progress}%` }}
            />
          </div>
        </div>
      )}

      {lastError && !isTranscribing && (
        <div className="shrink-0 border-b border-status-danger/30 bg-status-danger/10 px-2.5 py-1.5 text-[11px] text-status-danger">
          {lastError}
        </div>
      )}

      {words.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 text-center">
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-hairline bg-control text-accent">
            <Subtitles className="h-4 w-4" />
          </div>
          <div className="space-y-1">
            <p className="text-[12px] font-medium text-text-primary">No captions yet</p>
            <p className="text-[11px] leading-snug text-text-muted">
              {media?.path
                ? 'Run local faster-whisper with word-level timestamps.'
                : 'Import a video and generate captions offline with Whisper.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={Boolean(activeJob)}
            className="mt-1 flex h-[28px] items-center gap-1.5 rounded-[4px] bg-accent px-3 text-[12px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Subtitles className="h-3.5 w-3.5" />
            <span>Generate Captions</span>
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          className="relative flex-1 overflow-y-auto"
        >
          <div style={{ height: totalHeight, position: 'relative' }}>
          {visibleWords.map((item, offset) => {
            const index = startIndex + offset;
            const isSelected = item.id === selectedWordId;
            const isActive = item.id === activeId;

            return (
              <div
                key={item.id}
                style={{
                  position: 'absolute',
                  top: index * ROW_HEIGHT,
                  left: 0,
                  right: 0,
                  height: ROW_HEIGHT,
                }}
                onClick={() => {
                  selectWord(item.id);
                  onSeek(item.start);
                }}
                className={[
                  'group flex items-center gap-1.5 border-b border-hairline px-2 transition-colors duration-100',
                  isActive
                    ? 'bg-accent/10'
                    : isSelected
                      ? 'bg-control'
                      : 'hover:bg-control/50',
                ].join(' ')}
              >
                <span className="tabular-nums-mono w-[46px] shrink-0 text-[10px] text-text-muted">
                  {formatShortTime(item.start)}
                </span>

                <input
                  type="text"
                  value={item.word}
                  onChange={(e) => updateWordText(item.id, e.target.value)}
                  onFocus={() => {
                    selectWord(item.id);
                    onSeek(item.start);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      splitLineAfter(item.id);
                    } else if (e.key === 'Backspace' && e.currentTarget.selectionStart === 0) {
                      e.preventDefault();
                      mergeWithNext(item.id);
                    } else if (e.key.toLowerCase() === 'k' && e.ctrlKey) {
                      e.preventDefault();
                      toggleKeywordAccent(item.id);
                    }
                  }}
                  className={[
                    'h-[24px] min-w-0 flex-1 rounded-[3px] border bg-transparent px-1.5 text-[12px] outline-none',
                    isActive
                      ? 'border-accent/60 font-medium text-accent'
                      : 'border-transparent text-text-primary focus:border-border-active focus:bg-canvas',
                  ].join(' ')}
                />

                <div className="flex shrink-0 items-center gap-0.5 opacity-60 group-hover:opacity-100">
                  <button
                    type="button"
                    title="Toggle Keyword Accent"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleKeywordAccent(item.id);
                    }}
                    className={[
                      'flex h-[20px] w-[20px] items-center justify-center rounded-[3px] transition-colors duration-100',
                      item.isAccentKeyword
                        ? 'bg-accent/20 text-accent'
                        : 'text-text-muted hover:bg-control-hover hover:text-text-primary',
                    ].join(' ')}
                  >
                    <Sparkles className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Split Line After (Enter)"
                    onClick={(e) => {
                      e.stopPropagation();
                      splitLineAfter(item.id);
                    }}
                    className={[
                      'flex h-[20px] w-[20px] items-center justify-center rounded-[3px] transition-colors duration-100',
                      item.lineBreakAfter
                        ? 'bg-accent/20 text-accent'
                        : 'text-text-muted hover:bg-control-hover hover:text-text-primary',
                    ].join(' ')}
                  >
                    <CornerDownLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Merge Next (Backspace)"
                    onClick={(e) => {
                      e.stopPropagation();
                      mergeWithNext(item.id);
                    }}
                    className="flex h-[20px] w-[20px] items-center justify-center rounded-[3px] text-text-muted transition-colors duration-100 hover:bg-control-hover hover:text-text-primary"
                  >
                    <Merge className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
