import type { CaptionStylePreset } from '@/types/preset';
import type { TranscriptSegment, WordToken } from '@/types/transcript';
import type { AspectRatio } from '@/utils/format';

export interface ProjectTranscriptData {
  words: WordToken[];
  translatedWords: WordToken[];
  segments: TranscriptSegment[];
  translatedSegments: TranscriptSegment[];
  sourceLanguage: string;
  targetLanguage: string;
  activeLanguage: string;
  bilingualEnabled: boolean;
  lastModelUsed: string | null;
}

export interface CaptionStudioProject {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  videoPath: string | null;
  aspectRatio: AspectRatio;
  captionPosition: {
    x: number;
    y: number;
  };
  transcript: ProjectTranscriptData;
  activePresetId: string;
  styleOverrides: CaptionStylePreset | null;
}

export interface RecentProjectEntry {
  id: string;
  name: string;
  path: string;
  videoFileName: string | null;
  wordCount: number;
  updatedAt: string;
}

export interface LoadedProjectPayload {
  path: string;
  json: string;
  videoExists: boolean;
}
