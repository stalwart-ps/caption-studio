import { create } from 'zustand';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { useStyleStore } from '@/store/useStyleStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import type {
  CaptionStudioProject,
  LoadedProjectPayload,
  RecentProjectEntry,
} from '@/types/project';
import type { AspectRatio } from '@/utils/format';

export type SegmentationStatus = 'idle' | 'running' | 'ready' | 'error';

export interface MediaInfo {
  path: string;
  fileName: string;
  srcUrl: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

const isTauriRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function fileNameFromPath(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function projectNameFromPath(filePath: string): string {
  const base = fileNameFromPath(filePath);
  return base.replace(/\.capproj$/i, '') || 'Untitled Project';
}

function buildSerializedProject(state: ProjectState): CaptionStudioProject {
  const tr = useTranscriptStore.getState();
  const st = useStyleStore.getState();
  const basePreset = st.presets.find((p) => p.id === st.activePresetId);
  const styleModified =
    !basePreset || JSON.stringify(basePreset) !== JSON.stringify(st.activeStyle);

  return {
    schemaVersion: 1,
    id: state.projectId,
    name: state.projectName,
    createdAt: state.createdAt,
    updatedAt: new Date().toISOString(),
    videoPath: state.media?.path ?? state.missingVideoPath ?? null,
    aspectRatio: state.aspectRatio,
    captionPosition: {
      x: st.activeStyle.layout.position.x,
      y: st.activeStyle.layout.position.y,
    },
    transcript: {
      words: tr.words,
      translatedWords: tr.translatedWords,
      segments: tr.segments,
      translatedSegments: tr.segments.filter((s) => Boolean(s.translatedText)),
      sourceLanguage: tr.sourceLanguage,
      targetLanguage: tr.targetLanguage,
      activeLanguage:
        tr.translatedWords.length > 0 && !tr.bilingualEnabled
          ? tr.targetLanguage
          : tr.sourceLanguage,
      bilingualEnabled: tr.bilingualEnabled,
      lastModelUsed: tr.lastModelUsed,
    },
    activePresetId: st.activePresetId,
    styleOverrides: styleModified ? st.activeStyle : null,
  };
}

interface ProjectState {
  projectId: string;
  projectName: string;
  projectFilePath: string | null;
  createdAt: string;
  updatedAt: string;
  isDirty: boolean;
  missingVideoPath: string | null;
  recentProjects: RecentProjectEntry[];
  isRecentModalOpen: boolean;
  projectStatus: string | null;

  media: MediaInfo | null;
  aspectRatio: AspectRatio;
  showSafeZones: boolean;
  timelineZoom: number; // px per second
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  activeTab: 'style' | 'motion' | 'transcript' | 'translate';
  segmentationStatus: SegmentationStatus;
  segmentationError: string | null;

  setMedia: (media: MediaInfo | null) => void;
  relinkVideo: (media: MediaInfo) => void;
  updateMediaMetadata: (partial: Partial<Pick<MediaInfo, 'width' | 'height' | 'duration' | 'fps'>>) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  toggleSafeZones: () => void;
  setTimelineZoom: (zoom: number) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setActiveTab: (tab: ProjectState['activeTab']) => void;
  setSegmentationState: (status: SegmentationStatus, error?: string | null) => void;
  clearSegmentationError: () => void;

  markDirty: () => void;
  setProjectName: (name: string) => void;
  setRecentModalOpen: (open: boolean) => void;
  clearProjectStatus: () => void;

  newProject: () => void;
  saveProject: () => Promise<boolean>;
  saveProjectAs: () => Promise<boolean>;
  openProject: () => Promise<boolean>;
  openRecentProject: (path: string) => Promise<boolean>;
  refreshRecentProjects: () => Promise<void>;
  renameRecentProject: (path: string, newName: string) => Promise<void>;
  duplicateRecentProject: (path: string) => Promise<void>;
  removeRecentProject: (path: string) => Promise<void>;
}

function hydrateFromLoadedPayload(
  payload: LoadedProjectPayload,
  set: (partial: Partial<ProjectState>) => void,
): boolean {
  let parsed: CaptionStudioProject;
  try {
    parsed = JSON.parse(payload.json) as CaptionStudioProject;
  } catch {
    set({ projectStatus: 'Invalid .capproj JSON format.' });
    return false;
  }

  if (parsed.schemaVersion !== 1 || !parsed.transcript) {
    set({ projectStatus: 'Unsupported .capproj schema version.' });
    return false;
  }

  // Hydrate transcript store
  useTranscriptStore.getState().hydrateTranscript({
    words: parsed.transcript.words ?? [],
    translatedWords: parsed.transcript.translatedWords ?? [],
    segments: parsed.transcript.segments ?? [],
    sourceLanguage: parsed.transcript.sourceLanguage ?? 'eng_Latn',
    targetLanguage: parsed.transcript.targetLanguage ?? 'hin_Deva',
    bilingualEnabled: parsed.transcript.bilingualEnabled ?? false,
    lastModelUsed: parsed.transcript.lastModelUsed ?? null,
  });

  // Hydrate style store (preset + overrides + caption position)
  useStyleStore
    .getState()
    .hydrateProjectStyle(parsed.activePresetId, parsed.styleOverrides ?? null);

  if (parsed.captionPosition) {
    useStyleStore.getState().updateStyle((d) => {
      d.layout.position.x = parsed.captionPosition.x;
      d.layout.position.y = parsed.captionPosition.y;
      return d;
    });
  }

  let nextMedia: MediaInfo | null = null;
  let missingVideoPath: string | null = null;

  if (parsed.videoPath && parsed.videoPath.trim()) {
    if (payload.videoExists) {
      nextMedia = {
        path: parsed.videoPath,
        fileName: fileNameFromPath(parsed.videoPath),
        srcUrl: isTauriRuntime() ? convertFileSrc(parsed.videoPath) : parsed.videoPath,
        width: 0,
        height: 0,
        fps: 30,
        duration: 0,
      };
    } else {
      missingVideoPath = parsed.videoPath;
    }
  }

  const lastWordEnd =
    parsed.transcript.words?.[parsed.transcript.words.length - 1]?.end ?? 0;

  set({
    projectId: parsed.id || generateProjectId(),
    projectName: parsed.name || projectNameFromPath(payload.path),
    projectFilePath: payload.path,
    createdAt: parsed.createdAt || new Date().toISOString(),
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    isDirty: false,
    media: nextMedia,
    missingVideoPath,
    aspectRatio: parsed.aspectRatio || '9:16',
    currentTime: 0,
    duration: Math.max(10, lastWordEnd + 1),
    isPlaying: false,
    segmentationStatus: 'idle',
    segmentationError: null,
    projectStatus: missingVideoPath
      ? `Opened "${parsed.name}" — video file missing`
      : `Opened "${parsed.name}"`,
  });
  return true;
}

const nowIso = () => new Date().toISOString();

export const useProjectStore = create<ProjectState>((set, get) => ({
  projectId: generateProjectId(),
  projectName: 'Untitled Project',
  projectFilePath: null,
  createdAt: nowIso(),
  updatedAt: nowIso(),
  isDirty: false,
  missingVideoPath: null,
  recentProjects: [],
  isRecentModalOpen: false,
  projectStatus: null,

  media: null,
  aspectRatio: '9:16',
  showSafeZones: true,
  timelineZoom: 96,
  currentTime: 0,
  duration: 28,
  fps: 30,
  isPlaying: false,
  activeTab: 'style',
  segmentationStatus: 'idle',
  segmentationError: null,

  setMedia: (media) =>
    set((state) => ({
      media,
      missingVideoPath: null,
      duration: media?.duration && media.duration > 0 ? media.duration : state.duration,
      fps: media?.fps && media.fps > 0 ? media.fps : state.fps,
      currentTime: 0,
      isPlaying: false,
      isDirty: true,
      segmentationStatus: 'idle',
      segmentationError: null,
    })),

  relinkVideo: (media) =>
    set((state) => ({
      media,
      missingVideoPath: null,
      duration: media.duration > 0 ? media.duration : state.duration,
      fps: media.fps > 0 ? media.fps : state.fps,
      isPlaying: false,
      isDirty: true,
      segmentationStatus: 'idle',
      segmentationError: null,
      projectStatus: `Relinked "${media.fileName}"`,
    })),

  updateMediaMetadata: (partial) =>
    set((state) => ({
      media: state.media ? { ...state.media, ...partial } : null,
      duration: partial.duration && partial.duration > 0 ? partial.duration : state.duration,
      fps: partial.fps && partial.fps > 0 ? partial.fps : state.fps,
    })),

  setAspectRatio: (aspectRatio) => set({ aspectRatio, isDirty: true }),
  toggleSafeZones: () => set((state) => ({ showSafeZones: !state.showSafeZones })),
  setTimelineZoom: (timelineZoom) => set({ timelineZoom: Math.max(20, Math.min(600, timelineZoom)) }),
  setCurrentTime: (currentTime) => set({ currentTime: Math.max(0, currentTime) }),
  setDuration: (duration) => set({ duration: Math.max(1, duration) }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setSegmentationState: (segmentationStatus, segmentationError = null) =>
    set({ segmentationStatus, segmentationError }),
  clearSegmentationError: () =>
    set((state) => ({
      segmentationError: null,
      segmentationStatus: state.segmentationStatus === 'error' ? 'error' : state.segmentationStatus,
    })),

  markDirty: () => set({ isDirty: true }),
  setProjectName: (projectName) => set({ projectName, isDirty: true }),
  setRecentModalOpen: (isRecentModalOpen) => set({ isRecentModalOpen }),
  clearProjectStatus: () => set({ projectStatus: null }),

  newProject: () => {
    const ts = nowIso();
    useTranscriptStore.getState().clearTranscript();
    useStyleStore.getState().selectPreset(useStyleStore.getState().presets[0]?.id ?? '');
    set({
      projectId: generateProjectId(),
      projectName: 'Untitled Project',
      projectFilePath: null,
      createdAt: ts,
      updatedAt: ts,
      isDirty: false,
      missingVideoPath: null,
      media: null,
      aspectRatio: '9:16',
      currentTime: 0,
      duration: 28,
      fps: 30,
      isPlaying: false,
      segmentationStatus: 'idle',
      segmentationError: null,
      projectStatus: 'New project created',
    });
  },

  saveProject: async () => {
    const state = get();
    if (!state.projectFilePath) {
      return state.saveProjectAs();
    }
    const payload = buildSerializedProject(state);
    const json = JSON.stringify(payload, null, 2);

    if (!isTauriRuntime()) {
      set({ updatedAt: payload.updatedAt, isDirty: false, projectStatus: 'Saved (browser preview)' });
      return true;
    }

    try {
      await invoke<string>('save_project_to_path', {
        path: state.projectFilePath,
        json,
      });
      set({
        updatedAt: payload.updatedAt,
        isDirty: false,
        projectStatus: `Saved "${state.projectName}"`,
      });
      void get().refreshRecentProjects();
      return true;
    } catch (err) {
      set({ projectStatus: `Save failed: ${err instanceof Error ? err.message : String(err)}` });
      return false;
    }
  },

  saveProjectAs: async () => {
    const state = get();
    const payload = buildSerializedProject(state);
    const json = JSON.stringify(payload, null, 2);

    if (!isTauriRuntime()) {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${state.projectName}.capproj`;
      a.click();
      URL.revokeObjectURL(url);
      set({ updatedAt: payload.updatedAt, isDirty: false, projectStatus: `Exported "${state.projectName}.capproj"` });
      return true;
    }

    try {
      const savedPath = await invoke<string | null>('save_project_as', {
        suggestedName: state.projectName,
        json,
      });
      if (!savedPath) return false;
      const derivedName = projectNameFromPath(savedPath);
      set({
        projectFilePath: savedPath,
        projectName: derivedName,
        updatedAt: payload.updatedAt,
        isDirty: false,
        projectStatus: `Saved "${derivedName}"`,
      });
      void get().refreshRecentProjects();
      return true;
    } catch (err) {
      set({ projectStatus: `Save As failed: ${err instanceof Error ? err.message : String(err)}` });
      return false;
    }
  },

  openProject: async () => {
    if (!isTauriRuntime()) {
      set({ projectStatus: 'Opening .capproj files requires the Tauri desktop app.' });
      return false;
    }
    try {
      const loaded = await invoke<LoadedProjectPayload | null>('open_project_dialog');
      if (!loaded) return false;
      const ok = hydrateFromLoadedPayload(loaded, set);
      if (ok) void get().refreshRecentProjects();
      return ok;
    } catch (err) {
      set({ projectStatus: `Open failed: ${err instanceof Error ? err.message : String(err)}` });
      return false;
    }
  },

  openRecentProject: async (path) => {
    if (!isTauriRuntime()) return false;
    try {
      const loaded = await invoke<LoadedProjectPayload>('open_project_from_path', { path });
      const ok = hydrateFromLoadedPayload(loaded, set);
      if (ok) {
        set({ isRecentModalOpen: false });
        void get().refreshRecentProjects();
      }
      return ok;
    } catch (err) {
      set({ projectStatus: `Open failed: ${err instanceof Error ? err.message : String(err)}` });
      return false;
    }
  },

  refreshRecentProjects: async () => {
    if (!isTauriRuntime()) return;
    try {
      const entries = await invoke<RecentProjectEntry[]>('list_recent_projects');
      set({ recentProjects: entries });
    } catch {
      // Non-fatal on fresh install
    }
  },

  renameRecentProject: async (path, newName) => {
    if (!isTauriRuntime()) return;
    const trimmed = newName.trim();
    if (!trimmed) return;
    try {
      const updated = await invoke<RecentProjectEntry[]>('rename_project_file', {
        path,
        newName: trimmed,
        updatedAt: nowIso(),
      });
      set((state) => ({
        recentProjects: updated,
        projectName:
          state.projectFilePath &&
          state.projectFilePath.toLowerCase() === path.toLowerCase()
            ? trimmed
            : state.projectName,
        projectStatus: `Renamed to "${trimmed}"`,
      }));
    } catch (err) {
      set({ projectStatus: `Rename failed: ${err instanceof Error ? err.message : String(err)}` });
    }
  },

  duplicateRecentProject: async (path) => {
    if (!isTauriRuntime()) return;
    const target = get().recentProjects.find((p) => p.path === path);
    const copyName = target ? `${target.name} Copy` : 'Project Copy';
    try {
      await invoke<RecentProjectEntry>('duplicate_project_file', {
        srcPath: path,
        newId: generateProjectId(),
        newName: copyName,
        timestamp: nowIso(),
      });
      await get().refreshRecentProjects();
      set({ projectStatus: `Duplicated "${copyName}"` });
    } catch (err) {
      set({
        projectStatus: `Duplicate failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  },

  removeRecentProject: async (path) => {
    if (!isTauriRuntime()) return;
    try {
      const updated = await invoke<RecentProjectEntry[]>('remove_recent_project', { path });
      set({ recentProjects: updated });
    } catch (err) {
      set({
        projectStatus: `Remove failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  },
}));
