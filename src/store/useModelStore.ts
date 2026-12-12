import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { useProjectStore } from '@/store/useProjectStore';
import { useTranscriptStore } from '@/store/useTranscriptStore';
import type { TranscriptSegment, WordToken } from '@/types/transcript';

export interface ModelStatus {
  id: string;
  family: 'whisper' | 'nllb' | string;
  displayName: string;
  repoId: string;
  path: string;
  expectedSizeMb: number;
  diskSizeBytes: number;
  installed: boolean;
}

export interface ModelsStatusPayload {
  modelsDir: string;
  models: ModelStatus[];
}

export interface WorkerProgressEvent {
  jobType: 'download' | 'transcribe' | 'translate' | 'segment' | string;
  stage: string;
  progress: number;
  message?: string | null;
  modelId?: string | null;
  device?: string | null;
  error?: string | null;
}

type WhisperModelKey = 'small' | 'large-v3-turbo' | 'large-v3';

function normalizeWhisperKey(modelId: string): WhisperModelKey | null {
  const key = modelId.replace(/^whisper-/, '');
  if (key === 'small' || key === 'large-v3-turbo' || key === 'large-v3') {
    return key;
  }
  return null;
}

function normalizeDeviceBadge(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'cache') return null;
  if (/cuda/i.test(trimmed)) return 'CUDA (GPU)';
  if (/cpu/i.test(trimmed)) return 'CPU (INT8)';
  return trimmed;
}

interface ActiveJob {
  jobType: string;
  stage: string;
  progress: number;
  message: string;
  modelId?: string | null;
}

interface ModelStoreState {
  modelsDir: string;
  models: ModelStatus[];
  selectedWhisperModel: WhisperModelKey;
  selectedDevice: 'auto' | 'cuda' | 'cpu';
  activeDevice: string | null;
  isModalOpen: boolean;
  modalPrompt: string | null;
  isLoadingModels: boolean;
  mattePaths: Record<string, string>;
  activeJob: ActiveJob | null;
  lastError: string | null;
  lastMessage: string | null;

  setModalOpen: (open: boolean, prompt?: string | null) => void;
  setSelectedWhisperModel: (model: 'small' | 'large-v3-turbo' | 'large-v3') => void;
  setSelectedDevice: (device: 'auto' | 'cuda' | 'cpu') => void;
  clearError: () => void;
  initProgressListener: () => Promise<UnlistenFn | null>;
  refreshModels: () => Promise<void>;
  downloadModel: (modelId: string) => Promise<void>;
  deleteModel: (modelId: string) => Promise<void>;
  transcribeVideo: (videoPath: string, lang?: string) => Promise<void>;
  translateTranscript: () => Promise<void>;
  segmentVideo: (videoPath: string, force?: boolean) => Promise<string | null>;
  cancelWorker: () => Promise<void>;
}

const isTauriRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const useModelStore = create<ModelStoreState>((set, get) => ({
  modelsDir: '%APPDATA%\\CaptionStudio\\models',
  models: [],
  selectedWhisperModel: 'large-v3-turbo',
  selectedDevice: 'auto',
  activeDevice: null,
  isModalOpen: false,
  modalPrompt: null,
  isLoadingModels: false,
  mattePaths: {},
  activeJob: null,
  lastError: null,
  lastMessage: null,

  setModalOpen: (isModalOpen, prompt) =>
    set((state) => ({
      isModalOpen,
      modalPrompt: isModalOpen ? (prompt !== undefined ? prompt : state.modalPrompt) : null,
    })),
  setSelectedWhisperModel: (selectedWhisperModel) => set({ selectedWhisperModel }),
  setSelectedDevice: (selectedDevice) => set({ selectedDevice }),
  clearError: () => set({ lastError: null }),

  initProgressListener: async () => {
    if (!isTauriRuntime()) return null;
    try {
      const unlisten = await listen<WorkerProgressEvent>('ai-worker-progress', (event) => {
        const p = event.payload;
        const reportedDevice = normalizeDeviceBadge(p.device);
        if (p.stage === 'error') {
          set((state) => ({
            activeJob: null,
            activeDevice: reportedDevice ?? state.activeDevice,
            lastError: p.error ?? 'AI worker failed.',
          }));
          return;
        }
        if (p.stage === 'complete') {
          set((state) => ({
            activeJob: null,
            activeDevice: reportedDevice ?? state.activeDevice,
            lastMessage: p.message ?? 'Completed.',
            lastError: null,
          }));
          return;
        }
        if (p.stage === 'cancelled') {
          set((state) => ({
            activeJob: null,
            activeDevice: reportedDevice ?? state.activeDevice,
            lastMessage: p.message ?? 'Cancelled.',
          }));
          return;
        }
        set((state) => ({
          activeJob: {
            jobType: p.jobType,
            stage: p.stage,
            progress: p.progress,
            message: p.message ?? `${p.stage}...`,
            modelId: p.modelId,
          },
          activeDevice: reportedDevice ?? state.activeDevice,
          lastError: null,
        }));
      });
      return unlisten;
    } catch {
      return null;
    }
  },

  refreshModels: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoadingModels: true });
    try {
      const payload = await invoke<ModelsStatusPayload>('list_models');
      const currentSelected = get().selectedWhisperModel;
      const installedWhispers = payload.models.filter(
        (m) => m.family === 'whisper' && m.installed,
      );
      let nextSelected = currentSelected;
      if (
        installedWhispers.length > 0 &&
        !installedWhispers.some((m) => m.id === `whisper-${currentSelected}`)
      ) {
        const fallbackKey = normalizeWhisperKey(installedWhispers[0].id);
        if (fallbackKey) {
          nextSelected = fallbackKey;
        }
      }
      set({
        modelsDir: payload.modelsDir,
        models: payload.models,
        selectedWhisperModel: nextSelected,
        isLoadingModels: false,
      });
    } catch (err) {
      set({
        isLoadingModels: false,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  downloadModel: async (modelId) => {
    if (!isTauriRuntime()) {
      set({ lastError: 'Model downloads require the Tauri desktop app.' });
      return;
    }
    set({
      lastError: null,
      lastMessage: null,
      activeJob: {
        jobType: 'download',
        stage: 'starting',
        progress: 1,
        message: `Starting download for ${modelId}...`,
        modelId,
      },
    });
    try {
      const payload = await invoke<ModelsStatusPayload>('download_model', { modelId });
      set({
        modelsDir: payload.modelsDir,
        models: payload.models,
        activeJob: null,
        modalPrompt: null,
        lastMessage: `${modelId} ready offline.`,
      });
    } catch (err) {
      set({
        activeJob: null,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  deleteModel: async (modelId) => {
    if (!isTauriRuntime()) return;
    set({ lastError: null });
    try {
      const payload = await invoke<ModelsStatusPayload>('delete_model', { modelId });
      set({
        modelsDir: payload.modelsDir,
        models: payload.models,
        lastMessage: `Removed ${modelId} from disk.`,
      });
    } catch (err) {
      set({
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  transcribeVideo: async (videoPath, lang = 'auto') => {
    if (!isTauriRuntime()) {
      set({
        isModalOpen: true,
        modalPrompt:
          'Offline transcription requires the Tauri desktop app with a local Whisper model downloaded to %APPDATA%\\CaptionStudio\\models\\whisper\\.',
        lastError: 'Offline transcription requires the Tauri desktop app.',
      });
      return;
    }

    // Refresh installed models on disk before spawning transcribe_worker.py
    await get().refreshModels();
    const { models, selectedWhisperModel, selectedDevice } = get();
    const installedWhispers = models.filter((m) => m.family === 'whisper' && m.installed);

    if (installedWhispers.length === 0) {
      set({
        isModalOpen: true,
        modalPrompt:
          'No Whisper model is downloaded yet in %APPDATA%\\CaptionStudio\\models\\whisper\\. Download a model below (Whisper Small is fastest to start) before generating captions.',
        lastError: null,
      });
      return;
    }

    // Use the user's selected model if installed, otherwise use the first installed Whisper model
    const preferredInstalled = installedWhispers.find(
      (m) => m.id === `whisper-${selectedWhisperModel}`,
    );
    const modelToUse = preferredInstalled
      ? selectedWhisperModel
      : (installedWhispers[0].id.replace(/^whisper-/, '') as
          | 'small'
          | 'large-v3-turbo'
          | 'large-v3');

    set({
      lastError: null,
      lastMessage: null,
      modalPrompt: null,
      activeJob: {
        jobType: 'transcribe',
        stage: 'starting',
        progress: 2,
        message: `Starting Whisper (${modelToUse})...`,
      },
    });
    try {
      const result = await invoke<{
        words: WordToken[];
        segments?: TranscriptSegment[];
        language?: string;
        model?: string;
      }>('run_transcription', {
        videoPath,
        model: modelToUse,
        lang,
        device: selectedDevice,
      });
      useTranscriptStore.getState().applyTranscriptionResult({
        words: result.words ?? [],
        segments: result.segments ?? [],
        language: result.language,
        model: result.model ?? modelToUse,
      });
      set({
        activeJob: null,
        lastMessage: `Generated ${result.words?.length ?? 0} words.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const missingModel = /no whisper model|model .* not found/i.test(message);
      set({
        activeJob: null,
        lastError: message,
        ...(missingModel
          ? {
              isModalOpen: true,
              modalPrompt:
                'No Whisper model is downloaded yet in %APPDATA%\\CaptionStudio\\models\\whisper\\. Download a model below before generating captions.',
            }
          : {}),
      });
    }
  },

  translateTranscript: async () => {
    if (!isTauriRuntime()) {
      set({ lastError: 'Offline translation requires the Tauri desktop app.' });
      return;
    }
    const tr = useTranscriptStore.getState();
    const { selectedDevice } = get();
    if (!tr.words.length) {
      set({ lastError: 'No transcript words to translate.' });
      return;
    }
    set({
      lastError: null,
      lastMessage: null,
      activeJob: {
        jobType: 'translate',
        stage: 'starting',
        progress: 2,
        message: `Starting NLLB-200 (${tr.sourceLanguage} -> ${tr.targetLanguage})...`,
      },
    });
    try {
      const result = await invoke<{
        translatedWords: WordToken[];
        segments?: TranscriptSegment[];
        targetLanguage?: string;
        bilingual?: boolean;
      }>('run_translation', {
        transcriptJson: {
          words: tr.words,
          segments: tr.segments,
        },
        src: tr.sourceLanguage,
        tgt: tr.targetLanguage,
        bilingual: tr.bilingualEnabled,
        device: selectedDevice,
      });
      useTranscriptStore.getState().applyTranslationResult({
        translatedWords: result.translatedWords ?? [],
        segments: result.segments ?? [],
        targetLanguage: result.targetLanguage ?? tr.targetLanguage,
        bilingual: result.bilingual ?? tr.bilingualEnabled,
      });
      set({
        activeJob: null,
        lastMessage: `Translated ${result.segments?.length ?? 0} phrases.`,
      });
    } catch (err) {
      set({
        activeJob: null,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  segmentVideo: async (videoPath, force = false) => {
    if (!isTauriRuntime()) {
      const msg = 'MODNet segmentation requires the Tauri desktop app.';
      useProjectStore.getState().setSegmentationState('error', msg);
      set({ lastError: msg });
      return null;
    }
    const existing = get().mattePaths[videoPath];
    if (!force && existing) {
      useProjectStore.getState().setSegmentationState('ready', null);
      return existing;
    }
    const { selectedDevice } = get();
    useProjectStore.getState().setSegmentationState('running', null);
    set({
      lastError: null,
      lastMessage: null,
      activeJob: {
        jobType: 'segment',
        stage: 'starting',
        progress: 2,
        message: 'Preparing MODNet speaker matte...',
      },
    });
    try {
      const result = await invoke<{
        mattePath: string;
        cached?: boolean;
        device?: string;
      }>('run_segmentation', {
        videoPath,
        device: selectedDevice,
        force,
      });
      const reportedDevice = normalizeDeviceBadge(result.device);
      useProjectStore.getState().setSegmentationState('ready', null);
      set((state) => ({
        mattePaths: { ...state.mattePaths, [videoPath]: result.mattePath },
        activeJob: null,
        activeDevice: reportedDevice ?? state.activeDevice,
        lastMessage: result.cached
          ? 'Loaded cached speaker matte.'
          : 'Speaker matte cached.',
      }));
      return result.mattePath;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      useProjectStore.getState().setSegmentationState('error', message);
      set({
        activeJob: null,
        lastError: message,
      });
      return null;
    }
  },

  cancelWorker: async () => {
    if (!isTauriRuntime()) return;
    try {
      const wasSegmenting = get().activeJob?.jobType === 'segment';
      await invoke<boolean>('cancel_ai_worker');
      if (wasSegmenting) {
        useProjectStore.getState().setSegmentationState('idle', null);
      }
      set({
        activeJob: null,
        lastMessage: 'Worker cancelled and memory released.',
      });
    } catch (err) {
      set({
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  },
}));
