import { useEffect } from 'react';
import { Download, HardDrive, RefreshCw, Square, Trash2, X } from 'lucide-react';
import { useModelStore } from '@/store/useModelStore';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function ModelsModal() {
  const isOpen = useModelStore((s) => s.isModalOpen);
  const modalPrompt = useModelStore((s) => s.modalPrompt);
  const modelsDir = useModelStore((s) => s.modelsDir);
  const models = useModelStore((s) => s.models);
  const isLoading = useModelStore((s) => s.isLoadingModels);
  const activeJob = useModelStore((s) => s.activeJob);
  const selectedWhisperModel = useModelStore((s) => s.selectedWhisperModel);
  const selectedDevice = useModelStore((s) => s.selectedDevice);
  const lastError = useModelStore((s) => s.lastError);
  const lastMessage = useModelStore((s) => s.lastMessage);

  const setModalOpen = useModelStore((s) => s.setModalOpen);
  const setSelectedWhisperModel = useModelStore((s) => s.setSelectedWhisperModel);
  const setSelectedDevice = useModelStore((s) => s.setSelectedDevice);
  const refreshModels = useModelStore((s) => s.refreshModels);
  const downloadModel = useModelStore((s) => s.downloadModel);
  const deleteModel = useModelStore((s) => s.deleteModel);
  const cancelWorker = useModelStore((s) => s.cancelWorker);

  useEffect(() => {
    if (isOpen) {
      void refreshModels();
    }
  }, [isOpen, refreshModels]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setModalOpen(false)}
    >
      <div
        className="w-full max-w-[540px] rounded-[6px] border border-hairline bg-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex h-[40px] items-center justify-between border-b border-hairline px-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-3.5 w-3.5 text-accent" />
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-primary">
              Offline AI Models
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshModels()}
              disabled={isLoading}
              title="Re-scan models directory"
              className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Prompt Banner when opened from missing-model guard */}
        {modalPrompt && (
          <div className="border-b border-accent/30 bg-accent/10 px-3 py-2 text-[11px] leading-snug text-accent">
            {modalPrompt}
          </div>
        )}

        {/* Preferences Row */}
        <div className="grid grid-cols-2 gap-2 border-b border-hairline bg-canvas px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-secondary">Default Whisper</span>
            <select
              value={selectedWhisperModel}
              onChange={(e) =>
                setSelectedWhisperModel(e.target.value as 'small' | 'large-v3-turbo' | 'large-v3')
              }
              className="h-[24px] rounded-[4px] border border-hairline bg-control px-1.5 text-[11px] font-medium text-text-primary outline-none focus:border-accent"
            >
              <option value="small">Small</option>
              <option value="large-v3-turbo">Large-v3-Turbo</option>
              <option value="large-v3">Large-v3</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-secondary">Compute Device</span>
            <select
              value={selectedDevice}
              onChange={(e) => setSelectedDevice(e.target.value as 'auto' | 'cuda' | 'cpu')}
              className="h-[24px] rounded-[4px] border border-hairline bg-control px-1.5 text-[11px] font-medium text-text-primary outline-none focus:border-accent"
            >
              <option value="auto">Auto</option>
              <option value="cuda">CUDA (GPU)</option>
              <option value="cpu">CPU</option>
            </select>
          </div>
        </div>

        {/* Model List */}
        <div className="divide-y divide-hairline">
          {models.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-text-muted">
              No models scanned yet. Run in the Tauri desktop shell to manage local weights.
            </div>
          ) : (
            models.map((model) => {
              const isDownloadingThis =
                activeJob?.jobType === 'download' && activeJob.modelId === model.id;
              return (
                <div
                  key={model.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={[
                          'h-[6px] w-[6px] shrink-0 rounded-full',
                          model.installed ? 'bg-status-ready' : 'bg-text-muted',
                        ].join(' ')}
                      />
                      <span className="truncate text-[12px] font-medium text-text-primary">
                        {model.displayName}
                      </span>
                      {model.family === 'nllb' && (
                        <span className="rounded-[3px] border border-hairline bg-control px-1.5 py-0.5 text-[10px] text-text-muted">
                          Optional
                        </span>
                      )}
                      <span className="tabular-nums-mono rounded-[3px] border border-hairline bg-canvas px-1.5 py-0.5 text-[10px] text-text-secondary">
                        {model.installed
                          ? formatBytes(model.diskSizeBytes)
                          : `~${model.expectedSizeMb} MB`}
                      </span>
                    </div>
                    <div className="tabular-nums-mono mt-0.5 truncate text-[10px] text-text-muted">
                      {model.repoId}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isDownloadingThis ? (
                      <button
                        type="button"
                        onClick={() => void cancelWorker()}
                        className="flex h-[24px] items-center gap-1 rounded-[4px] border border-status-danger/50 bg-status-danger/10 px-2 text-[11px] font-medium text-status-danger transition-colors duration-100 hover:bg-status-danger/20"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" />
                        <span className="tabular-nums-mono">{activeJob.progress}%</span>
                      </button>
                    ) : model.installed ? (
                      <button
                        type="button"
                        onClick={() => void deleteModel(model.id)}
                        disabled={Boolean(activeJob)}
                        title="Remove model from disk"
                        className="flex h-[24px] items-center gap-1 rounded-[4px] border border-hairline bg-control px-2 text-[11px] font-medium text-text-secondary transition-colors duration-100 hover:border-status-danger/50 hover:text-status-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void downloadModel(model.id)}
                        disabled={Boolean(activeJob)}
                        className="flex h-[24px] items-center gap-1 rounded-[4px] bg-accent px-2.5 text-[11px] font-semibold text-[#0B0C0E] transition-colors duration-100 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Active Progress Bar */}
        {activeJob && (
          <div className="border-t border-hairline bg-canvas px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="truncate text-text-secondary">{activeJob.message}</span>
              <span className="tabular-nums-mono ml-2 text-accent">{activeJob.progress}%</span>
            </div>
            <div className="h-[4px] w-full overflow-hidden rounded-[2px] bg-control">
              <div
                className="h-full bg-accent transition-[width] duration-100"
                style={{ width: `${activeJob.progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error / Status Footer */}
        {(lastError || lastMessage) && !activeJob && (
          <div
            className={[
              'border-t border-hairline px-3 py-1.5 text-[11px]',
              lastError ? 'bg-status-danger/10 text-status-danger' : 'bg-canvas text-text-secondary',
            ].join(' ')}
          >
            {lastError ?? lastMessage}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-hairline bg-canvas px-3 py-2">
          <span className="tabular-nums-mono truncate text-[10px] text-text-muted" title={modelsDir}>
            {modelsDir}
          </span>
          <span className="ml-2 shrink-0 text-[10px] text-text-muted">
            Ephemeral workers exit immediately
          </span>
        </div>
      </div>
    </div>
  );
}
