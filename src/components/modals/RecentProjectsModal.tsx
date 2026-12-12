import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  FilePlus2,
  FolderOpen,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useProjectStore } from '@/store/useProjectStore';

function formatRelativeDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RecentProjectsModal() {
  const isOpen = useProjectStore((s) => s.isRecentModalOpen);
  const recentProjects = useProjectStore((s) => s.recentProjects);
  const currentPath = useProjectStore((s) => s.projectFilePath);
  const setRecentModalOpen = useProjectStore((s) => s.setRecentModalOpen);
  const refreshRecentProjects = useProjectStore((s) => s.refreshRecentProjects);
  const openRecentProject = useProjectStore((s) => s.openRecentProject);
  const openProject = useProjectStore((s) => s.openProject);
  const newProject = useProjectStore((s) => s.newProject);
  const renameRecentProject = useProjectStore((s) => s.renameRecentProject);
  const duplicateRecentProject = useProjectStore((s) => s.duplicateRecentProject);
  const removeRecentProject = useProjectStore((s) => s.removeRecentProject);

  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (isOpen) {
      void refreshRecentProjects();
      setEditingPath(null);
    }
  }, [isOpen, refreshRecentProjects]);

  if (!isOpen) return null;

  const commitRename = async (path: string) => {
    const trimmed = draftName.trim();
    setEditingPath(null);
    if (!trimmed) return;
    await renameRecentProject(path, trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setRecentModalOpen(false)}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-[600px] flex-col rounded-[6px] border border-hairline bg-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-hairline px-3">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-accent" />
            <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-text-primary">
              Recent Projects
            </span>
            <span className="tabular-nums-mono rounded-[3px] border border-hairline bg-canvas px-1.5 py-0.5 text-[10px] text-text-muted">
              {recentProjects.length}/20
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                newProject();
                setRecentModalOpen(false);
              }}
              className="flex h-[24px] items-center gap-1 rounded-[4px] border border-hairline bg-control px-2 text-[11px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
            >
              <FilePlus2 className="h-3 w-3 text-text-secondary" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecentModalOpen(false);
                void openProject();
              }}
              className="flex h-[24px] items-center gap-1 rounded-[4px] border border-hairline bg-control px-2 text-[11px] font-medium text-text-primary transition-colors duration-100 hover:border-border-active hover:bg-control-hover"
            >
              <FolderOpen className="h-3 w-3 text-text-secondary" />
              <span>Browse...</span>
            </button>
            <button
              type="button"
              onClick={() => setRecentModalOpen(false)}
              className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* List */}
        <div className="min-h-0 flex-1 divide-y divide-hairline overflow-y-auto">
          {recentProjects.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[12px] font-medium text-text-secondary">
                No recent projects yet
              </p>
              <p className="mt-1 text-[11px] text-text-muted">
                Save your current workspace as a portable .capproj file (Ctrl+S).
              </p>
            </div>
          ) : (
            recentProjects.map((entry) => {
              const isCurrent =
                Boolean(currentPath) &&
                currentPath!.toLowerCase() === entry.path.toLowerCase();
              const isEditing = editingPath === entry.path;

              return (
                <div
                  key={entry.path}
                  onClick={() => {
                    if (!isEditing) {
                      void openRecentProject(entry.path);
                    }
                  }}
                  className={[
                    'group flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 transition-colors duration-100',
                    isCurrent ? 'bg-accent/5' : 'hover:bg-control/60',
                  ].join(' ')}
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={draftName}
                          autoFocus
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void commitRename(entry.path);
                            } else if (e.key === 'Escape') {
                              setEditingPath(null);
                            }
                          }}
                          className="h-[24px] flex-1 rounded-[4px] border border-accent bg-canvas px-2 text-[12px] font-medium text-text-primary outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void commitRename(entry.path)}
                          className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] bg-accent text-[#0B0C0E]"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[12px] font-medium text-text-primary">
                          {entry.name}
                        </span>
                        {isCurrent && (
                          <span className="rounded-[3px] border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">
                            Open
                          </span>
                        )}
                      </div>
                    )}

                    <div className="tabular-nums-mono mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-text-muted">
                      {entry.videoFileName && (
                        <span className="text-text-secondary">{entry.videoFileName}</span>
                      )}
                      <span>{entry.wordCount} words</span>
                      <span>{formatRelativeDate(entry.updatedAt)}</span>
                    </div>
                    <div
                      className="tabular-nums-mono mt-0.5 truncate text-[10px] text-text-muted/80"
                      title={entry.path}
                    >
                      {entry.path}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Rename project"
                      onClick={() => {
                        setEditingPath(entry.path);
                        setDraftName(entry.name);
                      }}
                      className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate project"
                      onClick={() => void duplicateRecentProject(entry.path)}
                      className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-border-active hover:text-text-primary"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Remove from list"
                      onClick={() => void removeRecentProject(entry.path)}
                      className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] border border-hairline bg-control text-text-secondary transition-colors duration-100 hover:border-status-danger/50 hover:text-status-danger"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-hairline bg-canvas px-3 py-1.5 text-[10px] text-text-muted">
          <span className="tabular-nums-mono">%APPDATA%\CaptionStudio\recent_projects.json</span>
          <span>Click any entry to open</span>
        </div>
      </div>
    </div>
  );
}
