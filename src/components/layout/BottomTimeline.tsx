import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Merge, Minus, Plus, Sparkles, Subtitles } from 'lucide-react';
import { useModelStore } from '@/store/useModelStore';
import { useProjectStore } from '@/store/useProjectStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import { clamp, formatShortTime } from '@/utils/format';
import { pickLocalVideo } from '@/utils/mediaPicker';

const EDGE_PAN_ZONE_PX = 48;
const EDGE_PAN_MAX_SPEED_PX = 18;
const ANCHOR_RATIO = 0.80;
const BACKWARD_SEEK_OFFSET_RATIO = 0.15;
const TIMELINE_ZOOM_MIN = 20;
const TIMELINE_ZOOM_MAX = 600;
const TIMELINE_ZOOM_STEP_FACTOR = 1.25;
const MIN_WORD_PILL_WIDTH_PX = 6;
const WORD_PILL_GAP_PX = 2;
const WORD_PILL_WIDE_THRESHOLD_PX = 26;

interface BottomTimelineProps {
  onSeek: (time: number) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

export function BottomTimeline({ onSeek, videoRef }: BottomTimelineProps) {
  const words = useTranscriptStore((s) => s.words);
  const selectedWordId = useTranscriptStore((s) => s.selectedWordId);
  const selectWord = useTranscriptStore((s) => s.selectWord);
  const splitLineAfter = useTranscriptStore((s) => s.splitLineAfter);
  const mergeWithNext = useTranscriptStore((s) => s.mergeWithNext);
  const toggleKeywordAccent = useTranscriptStore((s) => s.toggleKeywordAccent);

  const media = useProjectStore((s) => s.media);
  const setMedia = useProjectStore((s) => s.setMedia);
  const setActiveTab = useProjectStore((s) => s.setActiveTab);
  const timelineZoom = useProjectStore((s) => s.timelineZoom);
  const duration = useProjectStore((s) => s.duration);
  const setTimelineZoom = useProjectStore((s) => s.setTimelineZoom);

  const activeJob = useModelStore((s) => s.activeJob);
  const transcribeVideo = useModelStore((s) => s.transcribeVideo);

  const handleGenerateFromTimeline = async () => {
    let videoPath = media?.path;
    if (!videoPath) {
      const picked = await pickLocalVideo();
      if (!picked) return;
      setMedia(picked);
      videoPath = picked.path;
    }
    setActiveTab('transcript');
    await transcribeVideo(videoPath, 'auto');
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const autoFollowRef = useRef(true);
  const programmaticScrollLeftRef = useRef<number | null>(null);
  const pendingZoomAnchorRef = useRef<{
    timeAtCursor: number;
    cursorX: number;
  } | null>(null);
  const isDraggingRef = useRef(false);
  const lastClientXRef = useRef(0);
  const playbackRafRef = useRef<number | null>(null);
  const edgePanRafRef = useRef<number | null>(null);
  const [activeWordId, setActiveWordId] = useState<string | null>(null);

  const sortedWords = useMemo(
    () => [...words].sort((a, b) => a.start - b.start),
    [words],
  );

  const trackDuration = useMemo(() => {
    const lastWordEnd = sortedWords[sortedWords.length - 1]?.end ?? 0;
    return Math.max(duration, lastWordEnd + 1);
  }, [duration, sortedWords]);

  const totalWidth = Math.max(600, Math.ceil(trackDuration * timelineZoom));

  const trackDurationRef = useRef(trackDuration);
  trackDurationRef.current = trackDuration;

  const zoomRef = useRef(timelineZoom);
  const onSeekRef = useRef(onSeek);
  zoomRef.current = timelineZoom;
  onSeekRef.current = onSeek;

  const applyScrollLeft = useCallback((el: HTMLDivElement, next: number): boolean => {
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const clamped = clamp(next, 0, maxScroll);
    if (Math.abs(el.scrollLeft - clamped) < 0.5) return false;
    programmaticScrollLeftRef.current = clamped;
    el.scrollLeft = clamped;
    return true;
  }, []);

  const syncActiveWord = useCallback((t: number) => {
    const list = useTranscriptStore.getState().words;
    const found = list.find((w) => t >= w.start && t <= w.end);
    setActiveWordId((prev) => {
      const next = found?.id ?? null;
      return prev === next ? prev : next;
    });
  }, []);

  const followPlayhead = useCallback(
    (t: number, zoom: number) => {
      const el = scrollContainerRef.current;
      if (!el || !autoFollowRef.current || isDraggingRef.current) return;
      const viewportWidth = el.clientWidth;
      if (viewportWidth <= 0) return;

      const playheadX = Math.max(0, t * zoom);
      const anchorX = viewportWidth * ANCHOR_RATIO;
      const maxScroll = Math.max(0, el.scrollWidth - viewportWidth);

      if (playheadX < el.scrollLeft) {
        applyScrollLeft(el, Math.max(0, playheadX - viewportWidth * BACKWARD_SEEK_OFFSET_RATIO));
        return;
      }

      if (playheadX <= anchorX) {
        if (el.scrollLeft > 0) {
          applyScrollLeft(el, 0);
        }
      } else {
        applyScrollLeft(el, Math.min(maxScroll, playheadX - anchorX));
      }
    },
    [applyScrollLeft],
  );

  const stopPlaybackLoop = useCallback(() => {
    if (playbackRafRef.current !== null) {
      cancelAnimationFrame(playbackRafRef.current);
      playbackRafRef.current = null;
    }
  }, []);

  // 60fps active playback sync driven directly by video.currentTime (never onTimeUpdate).
  // Runs strictly while video.paused === false and cancels immediately on pause/ended/unmount.
  const startPlaybackLoop = useCallback(() => {
    stopPlaybackLoop();
    const tick = () => {
      const video = videoRef.current;
      if (!video || video.paused || video.ended) {
        playbackRafRef.current = null;
        return;
      }

      const t = video.currentTime;
      const zoom = zoomRef.current;
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translateX(${Math.max(0, t * zoom)}px)`;
      }
      followPlayhead(t, zoom);
      syncActiveWord(t);

      playbackRafRef.current = requestAnimationFrame(tick);
    };

    playbackRafRef.current = requestAnimationFrame(tick);
  }, [followPlayhead, stopPlaybackLoop, syncActiveWord, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      stopPlaybackLoop();
      return;
    }

    const handlePlay = () => {
      autoFollowRef.current = true;
      startPlaybackLoop();
    };
    const handlePauseOrEnd = () => {
      stopPlaybackLoop();
    };

    video.addEventListener('play', handlePlay);
    video.addEventListener('playing', handlePlay);
    video.addEventListener('pause', handlePauseOrEnd);
    video.addEventListener('ended', handlePauseOrEnd);
    video.addEventListener('emptied', handlePauseOrEnd);

    if (!video.paused && !video.ended) {
      startPlaybackLoop();
    }

    return () => {
      stopPlaybackLoop();
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('playing', handlePlay);
      video.removeEventListener('pause', handlePauseOrEnd);
      video.removeEventListener('ended', handlePauseOrEnd);
      video.removeEventListener('emptied', handlePauseOrEnd);
    };
  }, [media, startPlaybackLoop, stopPlaybackLoop, videoRef]);

  // Transient store subscription for paused scrubbing, frame stepping, zoom changes,
  // and mock timeline playback when no video element is loaded.
  useEffect(() => {
    let prevTime = useProjectStore.getState().currentTime;
    let prevPlaying = useProjectStore.getState().isPlaying;

    const syncFromStore = (t: number, zoom: number, isPlaying: boolean, hasMedia: boolean) => {
      const playbackStarted = !prevPlaying && isPlaying;
      const timeChangedWhilePaused = !isPlaying && Math.abs(t - prevTime) > 1e-6;
      if (playbackStarted || timeChangedWhilePaused) {
        autoFollowRef.current = true;
      }
      prevTime = t;
      prevPlaying = isPlaying;

      // When a video is actively playing, the dedicated video rAF loop drives the needle & scroll
      const video = videoRef.current;
      if (hasMedia && isPlaying && video && !video.paused && !video.ended) {
        return;
      }

      if (playheadRef.current) {
        playheadRef.current.style.transform = `translateX(${Math.max(0, t * zoom)}px)`;
      }
      followPlayhead(t, zoom);
      syncActiveWord(t);
    };

    const initial = useProjectStore.getState();
    syncFromStore(
      initial.currentTime,
      initial.timelineZoom,
      initial.isPlaying,
      Boolean(initial.media),
    );
    return useProjectStore.subscribe((state) => {
      syncFromStore(
        state.currentTime,
        state.timelineZoom,
        state.isPlaying,
        Boolean(state.media),
      );
    });
  }, [followPlayhead, syncActiveWord, videoRef]);

  // Re-apply cursor-anchored scroll position after React commits the new track width
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const el = scrollContainerRef.current;
    if (!anchor || !el) return;
    pendingZoomAnchorRef.current = null;
    const targetScrollLeft = Math.max(0, anchor.timeAtCursor * timelineZoom - anchor.cursorX);
    programmaticScrollLeftRef.current = targetScrollLeft;
    el.scrollLeft = targetScrollLeft;
  }, [timelineZoom]);

  // Convert vertical mouse wheel to horizontal scroll (unless Shift is held);
  // Ctrl+Wheel / trackpad pinch zooms anchored to the cursor timestamp.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const oldPxPerSec = useProjectStore.getState().timelineZoom;
        const rect = el.getBoundingClientRect();
        const cursorX = e.clientX - rect.left;
        const timeAtCursor = (el.scrollLeft + cursorX) / oldPxPerSec;

        const scaleFactor =
          Math.abs(e.deltaY) >= 40
            ? e.deltaY < 0
              ? TIMELINE_ZOOM_STEP_FACTOR
              : 1 / TIMELINE_ZOOM_STEP_FACTOR
            : Math.exp(-e.deltaY * 0.01);
        const newPxPerSec = clamp(
          oldPxPerSec * scaleFactor,
          TIMELINE_ZOOM_MIN,
          TIMELINE_ZOOM_MAX,
        );
        if (Math.abs(newPxPerSec - oldPxPerSec) < 0.01) return;

        autoFollowRef.current = false;
        pendingZoomAnchorRef.current = { timeAtCursor, cursorX };
        useProjectStore.getState().setTimelineZoom(newPxPerSec);

        // Immediately expand/sync track width and scrollLeft so the word under the cursor stays locked
        if (trackRef.current) {
          const nextWidth = Math.max(600, Math.ceil(trackDurationRef.current * newPxPerSec));
          trackRef.current.style.width = `${nextWidth}px`;
        }
        const nextScrollLeft = Math.max(0, timeAtCursor * newPxPerSec - cursorX);
        programmaticScrollLeftRef.current = nextScrollLeft;
        el.scrollLeft = nextScrollLeft;
        return;
      }

      if (Math.abs(e.deltaY) > 0 || Math.abs(e.deltaX) > 0) {
        autoFollowRef.current = false;
      }
      if (!e.shiftKey && Math.abs(e.deltaY) > 0 && Math.abs(e.deltaX) === 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const target = programmaticScrollLeftRef.current;
    if (target !== null) {
      if (Math.abs(el.scrollLeft - target) <= 2) {
        programmaticScrollLeftRef.current = null;
        return;
      }
      programmaticScrollLeftRef.current = null;
    }
    if (!isDraggingRef.current) {
      autoFollowRef.current = false;
    }
  };

  const handleContainerPointerDown = () => {
    // Ruler, word track, word pills, and playhead call stopPropagation(),
    // so pointerdown reaching the scroll container indicates scrollbar interaction.
    autoFollowRef.current = false;
  };

  const { majorTicks, minorTicks } = useMemo(() => {
    const majorStep =
      timelineZoom >= 240 ? 0.5 : timelineZoom >= 110 ? 1 : timelineZoom >= 50 ? 2 : 5;
    const minorStep = majorStep / 2;
    const major: number[] = [];
    const minor: number[] = [];
    const maxSec = Math.ceil(trackDuration);
    const totalMinorCount = Math.ceil(maxSec / minorStep);
    for (let i = 0; i <= totalMinorCount; i += 1) {
      const sec = Number((i * minorStep).toFixed(4));
      if (sec > maxSec) break;
      if (i % 2 === 0) {
        major.push(sec);
      } else {
        minor.push(sec);
      }
    }
    return { majorTicks: major, minorTicks: minor };
  }, [trackDuration, timelineZoom]);

  const wordLayouts = useMemo(() => {
    return sortedWords.map((word, index) => {
      const nextWord = sortedWords[index + 1];
      const left = word.start * timelineZoom;
      const rawWidth = Math.max(
        MIN_WORD_PILL_WIDTH_PX,
        (word.end - word.start) * timelineZoom,
      );
      const maxAvailableWidth = nextWord
        ? Math.max(
            MIN_WORD_PILL_WIDTH_PX,
            nextWord.start * timelineZoom - left - WORD_PILL_GAP_PX,
          )
        : rawWidth;
      const width = Math.min(rawWidth, maxAvailableWidth);
      return { word, left, width };
    });
  }, [sortedWords, timelineZoom]);

  const handleFitZoom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const safeDuration = Math.max(1, duration);
    const fitZoom = clamp(
      (el.clientWidth - 32) / safeDuration,
      TIMELINE_ZOOM_MIN,
      TIMELINE_ZOOM_MAX,
    );
    autoFollowRef.current = false;
    setTimelineZoom(fitZoom);
    programmaticScrollLeftRef.current = 0;
    el.scrollLeft = 0;
  }, [duration, setTimelineZoom]);

  const handleStepZoom = useCallback(
    (direction: 'in' | 'out') => {
      const factor =
        direction === 'in' ? TIMELINE_ZOOM_STEP_FACTOR : 1 / TIMELINE_ZOOM_STEP_FACTOR;
      const nextZoom = clamp(
        timelineZoom * factor,
        TIMELINE_ZOOM_MIN,
        TIMELINE_ZOOM_MAX,
      );
      autoFollowRef.current = false;
      setTimelineZoom(nextZoom);
    },
    [setTimelineZoom, timelineZoom],
  );

  const stopEdgePanLoop = useCallback(() => {
    if (edgePanRafRef.current !== null) {
      cancelAnimationFrame(edgePanRafRef.current);
      edgePanRafRef.current = null;
    }
  }, []);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left + el.scrollLeft;
      const maxDuration = Math.max(0, useProjectStore.getState().duration);
      const newTime = clamp(x / zoomRef.current, 0, maxDuration);

      autoFollowRef.current = true;
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translateX(${Math.max(0, newTime * zoomRef.current)}px)`;
      }
      syncActiveWord(newTime);
      onSeekRef.current(newTime);
    },
    [syncActiveWord],
  );

  const startEdgePanLoop = useCallback(() => {
    stopEdgePanLoop();

    const step = () => {
      if (!isDraggingRef.current) {
        edgePanRafRef.current = null;
        return;
      }

      const el = scrollContainerRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const clientX = lastClientXRef.current;
        const distLeft = clientX - rect.left;
        const distRight = rect.right - clientX;

        let delta = 0;
        if (distLeft < EDGE_PAN_ZONE_PX) {
          const ratio = clamp((EDGE_PAN_ZONE_PX - distLeft) / EDGE_PAN_ZONE_PX, 0, 1);
          delta = -ratio * EDGE_PAN_MAX_SPEED_PX;
        } else if (distRight < EDGE_PAN_ZONE_PX) {
          const ratio = clamp((EDGE_PAN_ZONE_PX - distRight) / EDGE_PAN_ZONE_PX, 0, 1);
          delta = ratio * EDGE_PAN_MAX_SPEED_PX;
        }

        if (delta !== 0) {
          const moved = applyScrollLeft(el, el.scrollLeft + delta);
          if (moved) {
            scrubFromClientX(clientX);
          }
        }
      }

      edgePanRafRef.current = requestAnimationFrame(step);
    };

    edgePanRafRef.current = requestAnimationFrame(step);
  }, [applyScrollLeft, scrubFromClientX, stopEdgePanLoop]);

  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      stopPlaybackLoop();
      stopEdgePanLoop();
      cleanupDragRef.current?.();
    };
  }, [stopEdgePanLoop, stopPlaybackLoop]);

  const handleScrubStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      cleanupDragRef.current?.();
      isDraggingRef.current = true;
      autoFollowRef.current = true;
      lastClientXRef.current = e.clientX;

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'ew-resize';
      document.body.style.userSelect = 'none';

      scrubFromClientX(e.clientX);
      startEdgePanLoop();

      const handlePointerMove = (moveEvent: PointerEvent) => {
        lastClientXRef.current = moveEvent.clientX;
        scrubFromClientX(moveEvent.clientX);
      };

      const handlePointerUp = () => {
        isDraggingRef.current = false;
        stopEdgePanLoop();
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current = handlePointerUp;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    },
    [scrubFromClientX, startEdgePanLoop, stopEdgePanLoop],
  );

  return (
    <section className="flex min-h-0 flex-[28] flex-col bg-canvas">
      {/* Timeline Header */}
      <div className="flex h-[28px] shrink-0 items-center justify-between border-b border-hairline bg-panel px-3">
        <div className="flex items-center gap-3">
          <span className="section-header">Timeline</span>
          {selectedWordId && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => splitLineAfter(selectedWordId)}
                className="flex h-[20px] items-center gap-1 rounded-[3px] border border-hairline bg-control px-1.5 text-[10px] font-medium text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                title="Split Line (Enter)"
              >
                <CornerDownLeft className="h-2.5 w-2.5" />
                <span>Split</span>
              </button>
              <button
                type="button"
                onClick={() => mergeWithNext(selectedWordId)}
                className="flex h-[20px] items-center gap-1 rounded-[3px] border border-hairline bg-control px-1.5 text-[10px] font-medium text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                title="Merge Next (Backspace)"
              >
                <Merge className="h-2.5 w-2.5" />
                <span>Merge</span>
              </button>
              <button
                type="button"
                onClick={() => toggleKeywordAccent(selectedWordId)}
                className="flex h-[20px] items-center gap-1 rounded-[3px] border border-hairline bg-control px-1.5 text-[10px] font-medium text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                title="Toggle Keyword Accent (K)"
              >
                <Sparkles className="h-2.5 w-2.5" />
                <span>Accent</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleStepZoom('out')}
            disabled={timelineZoom <= TIMELINE_ZOOM_MIN + 0.01}
            className="flex h-[20px] w-[20px] items-center justify-center rounded-[3px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            title="Zoom out"
          >
            <Minus className="h-3 w-3" />
          </button>
          <input
            type="range"
            min={TIMELINE_ZOOM_MIN}
            max={TIMELINE_ZOOM_MAX}
            step={1}
            value={Math.round(timelineZoom)}
            onChange={(e) => {
              autoFollowRef.current = false;
              setTimelineZoom(Number(e.target.value));
            }}
            aria-label="Timeline zoom"
            className="timeline-zoom-slider w-[84px]"
          />
          <button
            type="button"
            onClick={() => handleStepZoom('in')}
            disabled={timelineZoom >= TIMELINE_ZOOM_MAX - 0.01}
            className="flex h-[20px] w-[20px] items-center justify-center rounded-[3px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            title="Zoom in"
          >
            <Plus className="h-3 w-3" />
          </button>
          <span className="tabular-nums-mono w-[48px] text-right text-[10px] text-text-muted">
            {Math.round(timelineZoom)}px/s
          </span>
          <button
            type="button"
            onClick={handleFitZoom}
            className="flex h-[20px] items-center justify-center rounded-[3px] border border-hairline bg-control px-1.5 text-[10px] font-medium text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
            title="Fit timeline to window"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Scrollable Track */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        onPointerDown={handleContainerPointerDown}
        style={{ scrollBehavior: 'auto' }}
        className="relative flex-1 overflow-x-auto overflow-y-hidden scroll-auto"
      >
        <div
          ref={trackRef}
          style={{ width: totalWidth }}
          className="relative h-full min-w-full bg-canvas"
        >
          {/* Ruler */}
          <div
            onPointerDown={handleScrubStart}
            className="relative h-[22px] w-full cursor-ew-resize select-none border-b border-hairline bg-panel/60"
          >
            {minorTicks.map((sec) => (
              <div
                key={`minor-${sec}`}
                style={{ left: sec * timelineZoom }}
                className="pointer-events-none absolute bottom-0 h-[5px] border-l border-hairline"
              />
            ))}
            {majorTicks.map((sec) => (
              <div
                key={`major-${sec}`}
                style={{ left: sec * timelineZoom }}
                className="pointer-events-none absolute top-0 flex h-full flex-col justify-between border-l border-hairline pl-1"
              >
                <span className="tabular-nums-mono whitespace-nowrap text-[10px] text-text-muted">
                  {formatShortTime(sec)}
                </span>
              </div>
            ))}
          </div>

          {/* Caption Word Track */}
          <div
            onPointerDown={handleScrubStart}
            className="relative h-[calc(100%-22px)] w-full cursor-ew-resize select-none"
          >
            {/* Subtle background track lane */}
            <div className="pointer-events-none absolute left-0 right-0 top-3 h-[28px] border-y border-hairline bg-[#0E1014]" />

            {words.length === 0 ? (
              <div className="pointer-events-none sticky left-0 right-0 flex h-full w-full items-center justify-center px-4">
                <div className="pointer-events-auto flex items-center gap-3 rounded-[4px] border border-hairline bg-panel px-3 py-1.5">
                  <span className="text-[11px] text-text-secondary">
                    {activeJob?.jobType === 'transcribe'
                      ? `${activeJob.message} (${activeJob.progress}%)`
                      : 'No captions on timeline yet'}
                  </span>
                  {activeJob?.jobType !== 'transcribe' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleGenerateFromTimeline();
                      }}
                      disabled={Boolean(activeJob)}
                      className="flex h-[24px] items-center gap-1.5 rounded-[4px] bg-accent px-2.5 text-[11px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Subtitles className="h-3 w-3" />
                      <span>Generate Captions</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              wordLayouts.map(({ word, left, width }) => {
                const isActive = word.id === activeWordId;
                const isSelected = word.id === selectedWordId;
                const isWide = width >= WORD_PILL_WIDE_THRESHOLD_PX;

                return (
                  <button
                    key={word.id}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      autoFollowRef.current = true;
                      selectWord(word.id);
                      onSeek(word.start);
                    }}
                    style={{ left, width }}
                    className={[
                      'absolute top-[14px] flex h-[24px] items-center justify-center overflow-hidden text-ellipsis whitespace-nowrap rounded-[4px] border text-[11px] font-medium transition-colors duration-100',
                      isWide ? 'px-1.5' : 'px-0.5',
                      isActive
                        ? 'z-10 border-accent bg-accent/15 text-text-primary'
                        : isSelected
                          ? 'z-10 border-border-active bg-control-hover text-text-primary'
                          : 'border-hairline bg-control text-text-secondary hover:border-border-active hover:bg-control-hover hover:text-text-primary',
                    ].join(' ')}
                    title={`${word.word} (${word.start.toFixed(2)}s - ${word.end.toFixed(2)}s)`}
                  >
                    <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                      {word.word}
                    </span>
                    {word.isAccentKeyword && isWide && (
                      <span className="ml-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    )}
                  </button>
                );
              })
            )}

            {/* Playhead Needle (#F59E0B) with 12px centered grab hit-area */}
            <div
              ref={playheadRef}
              className="pointer-events-none absolute -top-[22px] bottom-0 left-0 z-20 w-[1.5px] bg-accent will-change-transform"
            >
              <div
                onPointerDown={handleScrubStart}
                className="pointer-events-auto absolute -left-[5.25px] bottom-0 top-0 w-[12px] cursor-ew-resize"
                aria-label="Playhead scrubber"
              />
              <div className="pointer-events-none absolute -left-[4px] top-0 h-[8px] w-[9px] rounded-b-[2px] bg-accent" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
