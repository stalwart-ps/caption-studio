import { useCallback, useEffect, useRef } from 'react';
import { TopBar } from '@/components/layout/TopBar';
import { LeftPresetDock } from '@/components/layout/LeftPresetDock';
import { CenterViewport } from '@/components/layout/CenterViewport';
import { BottomTimeline } from '@/components/layout/BottomTimeline';
import { RightInspector } from '@/components/layout/RightInspector';
import { useProjectStore } from '@/store/useProjectStore';
import { useStyleStore } from '@/store/useStyleStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';

export function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // On-demand playback loop: completely halted when paused (0% idle CPU/GPU)
  const startPlaybackLoop = useCallback(() => {
    stopLoop();
    let lastTs = performance.now();

    const tick = (now: number) => {
      const state = useProjectStore.getState();
      if (!state.isPlaying) {
        stopLoop();
        return;
      }

      const video = videoRef.current;
      if (state.media && video && !video.paused) {
        state.setCurrentTime(video.currentTime);
        if (video.ended) {
          state.setIsPlaying(false);
          stopLoop();
          return;
        }
      } else if (!state.media) {
        // Mock timeline clock when no video is loaded
        const dt = (now - lastTs) / 1000;
        const nextTime = state.currentTime + dt;
        if (nextTime >= state.duration) {
          state.setCurrentTime(0);
          state.setIsPlaying(false);
          stopLoop();
          return;
        }
        state.setCurrentTime(nextTime);
      }

      lastTs = now;
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [stopLoop]);

  const handleSeek = useCallback((time: number) => {
    const state = useProjectStore.getState();
    const clamped = Math.max(0, Math.min(state.duration, time));
    state.setCurrentTime(clamped);
    if (videoRef.current && state.media) {
      videoRef.current.currentTime = clamped;
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    const state = useProjectStore.getState();
    const nextPlaying = !state.isPlaying;
    const video = videoRef.current;

    if (state.media && video) {
      if (nextPlaying) {
        void video.play();
      } else {
        video.pause();
      }
    }

    state.setIsPlaying(nextPlaying);
    if (nextPlaying) {
      startPlaybackLoop();
    } else {
      stopLoop();
    }
  }, [startPlaybackLoop, stopLoop]);

  const handleStepFrame = useCallback(
    (direction: -1 | 1) => {
      const state = useProjectStore.getState();
      if (state.isPlaying) {
        if (videoRef.current && state.media) {
          videoRef.current.pause();
        }
        state.setIsPlaying(false);
        stopLoop();
      }
      const step = 1 / Math.max(1, state.fps);
      handleSeek(state.currentTime + direction * step);
    },
    [handleSeek, stopLoop],
  );

  useEffect(() => {
    return () => stopLoop();
  }, [stopLoop]);

  // Global keyboard shortcuts: project I/O + transport (Space, Left/Right frame step, K accent toggle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const proj = useProjectStore.getState();
        if (e.shiftKey) {
          void proj.saveProjectAs();
        } else {
          void proj.saveProject();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void useProjectStore.getState().openProject();
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(1);
      } else if (e.key.toLowerCase() === 'k') {
        const selectedId = useTranscriptStore.getState().selectedWordId;
        if (selectedId) {
          e.preventDefault();
          useTranscriptStore.getState().toggleKeywordAccent(selectedId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepFrame, handleTogglePlay]);

  // Mark dirty & debounced auto-save (2s) on transcript or style edits once saved to disk
  useEffect(() => {
    let autoSaveTimer: number | null = null;

    const scheduleAutoSave = () => {
      const proj = useProjectStore.getState();
      if (!proj.isDirty) {
        proj.markDirty();
      }
      if (!proj.projectFilePath) return;
      if (autoSaveTimer !== null) {
        window.clearTimeout(autoSaveTimer);
      }
      autoSaveTimer = window.setTimeout(() => {
        autoSaveTimer = null;
        const latest = useProjectStore.getState();
        if (latest.projectFilePath && latest.isDirty) {
          void latest.saveProject();
        }
      }, 2000);
    };

    const unsubTranscript = useTranscriptStore.subscribe((state, prev) => {
      if (
        state.words !== prev.words ||
        state.translatedWords !== prev.translatedWords ||
        state.segments !== prev.segments ||
        state.sourceLanguage !== prev.sourceLanguage ||
        state.targetLanguage !== prev.targetLanguage ||
        state.bilingualEnabled !== prev.bilingualEnabled
      ) {
        scheduleAutoSave();
      }
    });

    const unsubStyle = useStyleStore.subscribe((state, prev) => {
      if (
        state.activePresetId !== prev.activePresetId ||
        state.activeStyle !== prev.activeStyle
      ) {
        scheduleAutoSave();
      }
    });

    return () => {
      unsubTranscript();
      unsubStyle();
      if (autoSaveTimer !== null) {
        window.clearTimeout(autoSaveTimer);
      }
    };
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-text-primary">
      <TopBar />
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <LeftPresetDock />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <CenterViewport
            videoRef={videoRef}
            onTogglePlay={handleTogglePlay}
            onStepFrame={handleStepFrame}
            onSeek={handleSeek}
          />
          <BottomTimeline onSeek={handleSeek} videoRef={videoRef} />
        </div>
        <RightInspector onSeek={handleSeek} />
      </main>
    </div>
  );
}

export default App;
