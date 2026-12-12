import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { MediaInfo } from '@/store/useProjectStore';

interface PickedVideoResult {
  path: string;
  fileName: string;
  extension: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function pickLocalVideo(): Promise<MediaInfo | null> {
  if (isTauriRuntime()) {
    const picked = await invoke<PickedVideoResult | null>('pick_video_file');
    if (!picked) return null;

    return {
      path: picked.path,
      fileName: picked.fileName,
      srcUrl: convertFileSrc(picked.path),
      width: 0,
      height: 0,
      fps: 30,
      duration: 0,
    };
  }

  // Browser dev fallback so UI remains testable outside the Tauri shell
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/quicktime,video/x-matroska,video/webm,.mp4,.mov,.mkv,.webm';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve({
        path: file.name,
        fileName: file.name,
        srcUrl: URL.createObjectURL(file),
        width: 0,
        height: 0,
        fps: 30,
        duration: 0,
      });
    };
    input.click();
  });
}
