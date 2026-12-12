import { groupTranscriptWords } from '@/engine/LayoutEngine';
import type { CaptionStylePreset } from '@/types/preset';
import type { WordToken } from '@/types/transcript';

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

function formatVttTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}.${pad3(ms)}`;
}

function applyCasing(text: string, casing: CaptionStylePreset['typography']['primary']['casing']): string {
  switch (casing) {
    case 'UPPERCASE':
      return text.toUpperCase();
    case 'lowercase':
      return text.toLowerCase();
    case 'Title Case':
      return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
    case 'as-spoken':
    default:
      return text;
  }
}

export function generateSrt(words: WordToken[], style: CaptionStylePreset): string {
  const groups = groupTranscriptWords(words, style.layout);
  if (groups.length === 0) return '';

  return groups
    .map((group, idx) => {
      const text = group.words
        .map((w) => {
          const raw = style.typography.primary.stripPunctuation
            ? w.word.replace(/[.,!?;:"'()[\]{}]/g, '')
            : w.word;
          return applyCasing(raw, style.typography.primary.casing);
        })
        .join(' ')
        .trim();
      const start = formatSrtTime(group.start);
      const end = formatSrtTime(Math.max(group.start + 0.08, group.end));
      return `${idx + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n')
    .concat('\n');
}

export function generateVtt(words: WordToken[], style: CaptionStylePreset): string {
  const groups = groupTranscriptWords(words, style.layout);
  const cues = groups
    .map((group, idx) => {
      const text = group.words
        .map((w) => {
          const raw = style.typography.primary.stripPunctuation
            ? w.word.replace(/[.,!?;:"'()[\]{}]/g, '')
            : w.word;
          return applyCasing(raw, style.typography.primary.casing);
        })
        .join(' ')
        .trim();
      const start = formatVttTime(group.start);
      const end = formatVttTime(Math.max(group.start + 0.08, group.end));
      return `${idx + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n');

  return cues ? `WEBVTT\n\n${cues}\n` : 'WEBVTT\n';
}
