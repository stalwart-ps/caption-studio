import { create } from 'zustand';
import type { TranscriptSegment, WordToken } from '@/types/transcript';

interface TranscriptSnapshot {
  words: WordToken[];
  translatedWords: WordToken[];
  segments: TranscriptSegment[];
  sourceLanguage: string;
  targetLanguage: string;
  bilingualEnabled: boolean;
  lastModelUsed: string | null;
}

interface TranscriptState {
  words: WordToken[];
  translatedWords: WordToken[];
  segments: TranscriptSegment[];
  selectedWordId: string | null;
  sourceLanguage: string;
  targetLanguage: string;
  bilingualEnabled: boolean;
  lastModelUsed: string | null;

  selectWord: (id: string | null) => void;
  updateWordText: (id: string, text: string) => void;
  splitLineAfter: (id: string) => void;
  mergeWithNext: (id: string) => void;
  toggleKeywordAccent: (id: string) => void;
  setSourceLanguage: (code: string) => void;
  setTargetLanguage: (code: string) => void;
  toggleBilingual: () => void;
  applyTranscriptionResult: (payload: {
    words: WordToken[];
    segments?: TranscriptSegment[];
    language?: string;
    model?: string;
  }) => void;
  applyTranslationResult: (payload: {
    translatedWords: WordToken[];
    segments?: TranscriptSegment[];
    targetLanguage?: string;
    bilingual?: boolean;
  }) => void;
  hydrateTranscript: (snapshot: Partial<TranscriptSnapshot>) => void;
  clearTranscript: () => void;
}

export const useTranscriptStore = create<TranscriptState>((set) => ({
  words: [],
  translatedWords: [],
  segments: [],
  selectedWordId: null,
  sourceLanguage: 'eng_Latn',
  targetLanguage: 'hin_Deva',
  bilingualEnabled: false,
  lastModelUsed: null,

  selectWord: (selectedWordId) => set({ selectedWordId }),

  updateWordText: (id, text) =>
    set((state) => ({
      words: state.words.map((w) => (w.id === id ? { ...w, word: text } : w)),
    })),

  splitLineAfter: (id) =>
    set((state) => ({
      words: state.words.map((w) =>
        w.id === id ? { ...w, lineBreakAfter: !w.lineBreakAfter } : w,
      ),
    })),

  mergeWithNext: (id) =>
    set((state) => {
      const idx = state.words.findIndex((w) => w.id === id);
      if (idx === -1 || idx >= state.words.length - 1) return state;

      const current = state.words[idx];
      const next = state.words[idx + 1];
      const merged: WordToken = {
        ...current,
        word: `${current.word} ${next.word}`.trim(),
        end: next.end,
        confidence: Math.min(current.confidence, next.confidence),
        isAccentKeyword: current.isAccentKeyword || next.isAccentKeyword,
        lineBreakAfter: next.lineBreakAfter,
      };

      const nextWords = [...state.words];
      nextWords.splice(idx, 2, merged);
      return {
        words: nextWords,
        selectedWordId: merged.id,
      };
    }),

  toggleKeywordAccent: (id) =>
    set((state) => ({
      words: state.words.map((w) =>
        w.id === id ? { ...w, isAccentKeyword: !w.isAccentKeyword } : w,
      ),
    })),

  setSourceLanguage: (sourceLanguage) => set({ sourceLanguage }),
  setTargetLanguage: (targetLanguage) => set({ targetLanguage }),
  toggleBilingual: () => set((state) => ({ bilingualEnabled: !state.bilingualEnabled })),

  applyTranscriptionResult: ({ words, segments, model }) =>
    set({
      words,
      segments: segments ?? [],
      translatedWords: [],
      selectedWordId: words[0]?.id ?? null,
      lastModelUsed: model ?? null,
    }),

  applyTranslationResult: ({ translatedWords, segments, targetLanguage, bilingual }) =>
    set((state) => ({
      translatedWords,
      segments: segments ?? state.segments,
      targetLanguage: targetLanguage ?? state.targetLanguage,
      bilingualEnabled: bilingual ?? state.bilingualEnabled,
    })),

  hydrateTranscript: (snapshot) =>
    set({
      words: snapshot.words ?? [],
      translatedWords: snapshot.translatedWords ?? [],
      segments: snapshot.segments ?? [],
      selectedWordId: snapshot.words?.[0]?.id ?? null,
      sourceLanguage: snapshot.sourceLanguage ?? 'eng_Latn',
      targetLanguage: snapshot.targetLanguage ?? 'hin_Deva',
      bilingualEnabled: snapshot.bilingualEnabled ?? false,
      lastModelUsed: snapshot.lastModelUsed ?? null,
    }),

  clearTranscript: () =>
    set({
      words: [],
      translatedWords: [],
      segments: [],
      selectedWordId: null,
      lastModelUsed: null,
    }),
}));

export function getActiveWordAtTime(words: WordToken[], time: number): WordToken | null {
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const item = words[mid];
    if (time < item.start) {
      hi = mid - 1;
    } else if (time > item.end) {
      lo = mid + 1;
    } else {
      return item;
    }
  }
  return null;
}
