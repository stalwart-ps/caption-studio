export interface WordToken {
  id: string;
  word: string;
  start: number;
  end: number;
  confidence: number;
  isAccentKeyword?: boolean;
  lineBreakAfter?: boolean;
}

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  translatedText?: string;
  wordIds: string[];
}

export interface LanguageOption {
  code: string;
  label: string;
}

export interface TrackMetadata {
  language: string;
  model: string;
  durationSec: number;
}
