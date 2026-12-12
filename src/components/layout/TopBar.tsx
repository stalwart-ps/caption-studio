import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Download,
  FilePlus2,
  Film,
  FolderOpen,
  LayoutGrid,
  Save,
  SaveAll,
  Shield,
  Square,
  Subtitles,
} from 'lucide-react';
import { useModelStore } from '@/store/useModelStore';
import { useProjectStore } from '@/store/useProjectStore';
import { ExportModal } from '@/components/modals/ExportModal';
import { ModelsModal } from '@/components/modals/ModelsModal';
import { RecentProjectsModal } from '@/components/modals/RecentProjectsModal';
import { pickLocalVideo } from '@/utils/mediaPicker';
import type { AspectRatio } from '@/utils/format';

const ASPECT_OPTIONS: AspectRatio[] = ['9:16', '16:9', '1:1'];

export function TopBar() {
  const projectName = useProjectStore((s) => s.projectName);
  const isDirty = useProjectStore((s) => s.isDirty);
  const newProject = useProjectStore((s) => s.newProject);
  const openProject = useProjectStore((s) => s.openProject);
  const saveProject = useProjectStore((s) => s.saveProject);
  const saveProjectAs = useProjectStore((s) => s.saveProjectAs);
  const setRecentModalOpen = useProjectStore((s) => s.setRecentModalOpen);
  const refreshRecentProjects = useProjectStore((s) => s.refreshRecentProjects);

  const media = useProjectStore((s) => s.media);
  const aspectRatio = useProjectStore((s) => s.aspectRatio);
  const showSafeZones = useProjectStore((s) => s.showSafeZones);
  const setMedia = useProjectStore((s) => s.setMedia);
  const setAspectRatio = useProjectStore((s) => s.setAspectRatio);
  const toggleSafeZones = useProjectStore((s) => s.toggleSafeZones);
  const setActiveTab = useProjectStore((s) => s.setActiveTab);

  const models = useModelStore((s) => s.models);
  const selectedWhisperModel = useModelStore((s) => s.selectedWhisperModel);
  const selectedDevice = useModelStore((s) => s.selectedDevice);
  const activeDevice = useModelStore((s) => s.activeDevice);
  const activeJob = useModelStore((s) => s.activeJob);
  const setModalOpen = useModelStore((s) => s.setModalOpen);
  const refreshModels = useModelStore((s) => s.refreshModels);
  const initProgressListener = useModelStore((s) => s.initProgressListener);
  const transcribeVideo = useModelStore((s) => s.transcribeVideo);
  const cancelWorker = useModelStore((s) => s.cancelWorker);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void refreshModels();
    void refreshRecentProjects();
    let cleanup: (() => void) | null = null;
    void initProgressListener().then((fn) => {
      cleanup = fn;
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, [initProgressListener, refreshModels, refreshRecentProjects]);

  useEffect(() => {
    if (!isProjectMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsProjectMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isProjectMenuOpen]);

  const installedWhisper =
    models.find((m) => m.id === `whisper-${selectedWhisperModel}` && m.installed) ??
    models.find((m) => m.family === 'whisper' && m.installed);
  const readyLabel = activeJob
    ? `${
        activeJob.jobType === 'download'
          ? 'Downloading'
          : activeJob.jobType === 'translate'
            ? 'Translating'
            : activeJob.jobType === 'segment'
              ? 'Segmenting'
              : 'Transcribing'
      } ${activeJob.progress}%`
    : installedWhisper
      ? `${installedWhisper.displayName.replace('Whisper ', '')} Ready`
      : 'Offline Ready';

  const hardwareBadge = activeDevice
    ? /cuda/i.test(activeDevice)
      ? 'CUDA'
      : 'CPU'
    : selectedDevice === 'cuda'
      ? 'CUDA'
      : selectedDevice === 'cpu'
        ? 'CPU'
        : null;
  const isCudaBadge = hardwareBadge === 'CUDA';

  const handleGenerateCaptions = async () => {
    if (!media?.path) {
      setModalOpen(true);
      return;
    }
    setActiveTab('transcript');
    await transcribeVideo(media.path, 'auto');
  };

  const handleImport = async () => {
    try {
      const next = await pickLocalVideo();
      if (next) {
        setMedia(next);
      }
    } catch (err) {
      console.error('Failed to import video:', err);
    }
  };

  return (
    <header className="flex h-[40px] w-full shrink-0 items-center justify-between border-b border-hairline bg-panel px-3">
      {/* Left: App mark + Project Switcher + Import + Media Badge */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex items-center gap-1.5">
          <div className="flex h-5 w-5 items-center justify-center rounded-[4px] bg-accent text-[#0B0C0E]">
            <Film className="h-3.5 w-3.5 stroke-[2.2]" />
          </div>
          <span className="hidden whitespace-nowrap text-[13px] font-semibold tracking-tight text-text-primary lg:inline">
            Caption Studio
          </span>
        </div>

        <div className="h-4 w-px bg-hairline" />

        {/* Project Dropdown / Switcher */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setIsProjectMenuOpen((v) => !v)}
            className="flex h-[26px] max-w-[180px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2 text-[12px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
            title="Project actions (Ctrl+O / Ctrl+S / Ctrl+Shift+S)"
          >
            <span className="truncate">{projectName}</span>
            {isDirty && (
              <span className="tabular-nums-mono shrink-0 text-accent" title="Unsaved changes">
                *
              </span>
            )}
            <ChevronDown className="h-3 w-3 shrink-0 text-text-secondary" />
          </button>

          {isProjectMenuOpen && (
            <div className="absolute left-0 top-[30px] z-50 w-[216px] rounded-[6px] border border-hairline bg-panel py-1">
              <button
                type="button"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  newProject();
                }}
                className="flex h-[28px] w-full items-center justify-between px-2.5 text-[12px] text-text-primary transition-colors duration-100 hover:bg-control-hover"
              >
                <span className="flex items-center gap-2">
                  <FilePlus2 className="h-3.5 w-3.5 text-text-secondary" />
                  <span>New Project</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  void openProject();
                }}
                className="flex h-[28px] w-full items-center justify-between px-2.5 text-[12px] text-text-primary transition-colors duration-100 hover:bg-control-hover"
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="h-3.5 w-3.5 text-text-secondary" />
                  <span>Open Project...</span>
                </span>
                <span className="tabular-nums-mono text-[10px] text-text-muted">Ctrl+O</span>
              </button>
              <div className="my-1 border-t border-hairline" />
              <button
                type="button"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  void saveProject();
                }}
                className="flex h-[28px] w-full items-center justify-between px-2.5 text-[12px] text-text-primary transition-colors duration-100 hover:bg-control-hover"
              >
                <span className="flex items-center gap-2">
                  <Save className="h-3.5 w-3.5 text-text-secondary" />
                  <span>Save</span>
                </span>
                <span className="tabular-nums-mono text-[10px] text-text-muted">Ctrl+S</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  void saveProjectAs();
                }}
                className="flex h-[28px] w-full items-center justify-between px-2.5 text-[12px] text-text-primary transition-colors duration-100 hover:bg-control-hover"
              >
                <span className="flex items-center gap-2">
                  <SaveAll className="h-3.5 w-3.5 text-text-secondary" />
                  <span>Save As...</span>
                </span>
                <span className="tabular-nums-mono text-[10px] text-text-muted">Ctrl+⇧+S</span>
              </button>
              <div className="my-1 border-t border-hairline" />
              <button
                type="button"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  setRecentModalOpen(true);
                }}
                className="flex h-[28px] w-full items-center justify-between px-2.5 text-[12px] text-text-primary transition-colors duration-100 hover:bg-control-hover"
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-text-secondary" />
                  <span>Recent Projects...</span>
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleImport}
          className="flex h-[26px] shrink-0 items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2.5 text-[12px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <FolderOpen className="h-3.5 w-3.5 text-text-secondary" />
          <span>Import Video</span>
        </button>

        {media ? (
          <div className="flex h-[24px] min-w-0 items-center gap-1.5 rounded-[4px] border border-hairline bg-canvas px-2">
            <span className="tabular-nums-mono truncate text-[11px] text-text-secondary">
              {media.fileName}
              {media.width > 0 && media.height > 0 ? ` · ${media.width}×${media.height}` : ''}
              {media.fps > 0 ? ` · ${media.fps}fps` : ''}
            </span>
          </div>
        ) : (
          <span className="tabular-nums-mono hidden text-[11px] text-text-muted sm:inline">
            No media loaded
          </span>
        )}
      </div>

      {/* Center: Aspect Ratio Switcher + Safe Zones */}
      <div className="flex items-center gap-2">
        <div className="flex h-[26px] items-center rounded-[4px] border border-hairline bg-canvas p-0.5">
          {ASPECT_OPTIONS.map((ratio) => {
            const active = aspectRatio === ratio;
            return (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspectRatio(ratio)}
                className={[
                  'tabular-nums-mono flex h-[20px] items-center rounded-[3px] px-2 text-[11px] font-medium transition-colors duration-100',
                  active
                    ? 'bg-control text-accent'
                    : 'text-text-secondary hover:text-text-primary',
                ].join(' ')}
              >
                {ratio}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={toggleSafeZones}
          className={[
            'flex h-[26px] items-center gap-1.5 rounded-[4px] border px-2 text-[11px] font-medium transition-colors duration-100',
            showSafeZones
              ? 'border-accent/60 bg-accent/10 text-accent'
              : 'border-hairline bg-control text-text-secondary hover:border-border-active hover:text-text-primary',
          ].join(' ')}
          title="Toggle TikTok / Reels / Shorts Safe-Zone Guides"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Safe Zones</span>
        </button>
      </div>

      {/* Right: Hardware/Model Pill + Generate + Models + Export */}
      <div className="flex items-center gap-2">
        <div className="hidden h-[24px] items-center gap-1.5 rounded-[4px] border border-hairline bg-canvas px-2 md:flex">
          <span
            className={[
              'h-[6px] w-[6px] rounded-full',
              activeJob
                ? 'bg-accent'
                : installedWhisper
                  ? 'bg-status-ready'
                  : 'bg-text-muted',
            ].join(' ')}
          />
          <span className="tabular-nums-mono text-[11px] text-text-secondary">
            {readyLabel}
          </span>
          {hardwareBadge && (
            <>
              <span className="h-3 w-px bg-hairline" />
              <span
                className="tabular-nums-mono text-[10px] font-semibold tracking-wide"
                style={{ color: isCudaBadge ? '#10B981' : '#8B92A0' }}
                title={activeDevice ?? `Preferred device: ${selectedDevice.toUpperCase()}`}
              >
                {hardwareBadge}
              </span>
            </>
          )}
        </div>

        {activeJob ? (
          <button
            type="button"
            onClick={() => void cancelWorker()}
            title="Cancel active AI worker"
            className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-status-danger/50 bg-status-danger/10 px-2.5 text-[11px] font-medium text-status-danger transition-colors duration-100 hover:bg-status-danger/20"
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            <span>Cancel</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleGenerateCaptions()}
            disabled={!media?.path}
            title={
              media?.path
                ? 'Run ephemeral faster-whisper transcription'
                : 'Import a video first to generate captions'
            }
            className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2.5 text-[12px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Subtitles className="h-3.5 w-3.5 text-accent" />
            <span>Generate Captions</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title="Manage local Whisper and NLLB-200 models"
          className="flex h-[26px] items-center gap-1.5 rounded-[4px] border border-hairline bg-control px-2.5 text-[12px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-text-secondary" />
          <span>Models</span>
        </button>

        <button
          type="button"
          onClick={() => setIsExportOpen(true)}
          title="Export video, alpha overlay, subtitles, or style preset"
          className="flex h-[26px] items-center gap-1.5 rounded-[4px] bg-accent px-3 text-[12px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover"
        >
          <Download className="h-3.5 w-3.5 stroke-[2.2]" />
          <span>Export</span>
        </button>
      </div>
      <ModelsModal />
      <RecentProjectsModal />
      <ExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />
    </header>
  );
}
