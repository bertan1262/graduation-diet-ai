import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ApiInspectorDrawer: React.FC = () => {
  const { inspectorOpen, setInspectorOpen, telemetry, clearTelemetry, apiBaseUrl } = useApp();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (inspectorOpen && !dialog.open) {
      dialog.showModal();
    } else if (!inspectorOpen && dialog.open) {
      dialog.close();
    }
  }, [inspectorOpen]);

  if (!inspectorOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="api-inspector-title"
      onCancel={(e) => {
        e.preventDefault();
        setInspectorOpen(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setInspectorOpen(false);
      }}
      className="fixed inset-0 m-0 ml-auto h-dvh max-h-dvh w-full max-w-lg bg-transparent p-0 backdrop:bg-slate-950/50 backdrop:backdrop-blur-xs"
    >
      <div className="w-full h-full bg-white dark:bg-[#0B0F19] border-l border-slate-200 dark:border-[#27354E] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-[#27354E]">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            <div>
              <h3 id="api-inspector-title" className="text-sm font-bold text-slate-900 dark:text-slate-50">Canlı API İnceleyici</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{apiBaseUrl}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearTelemetry}
              aria-label="Logları temizle"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Logları temizle"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setInspectorOpen(false)}
              aria-label="API İnceleyiciyi kapat"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {telemetry.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400">
              Henüz kaydedilmiş HTTP isteği yok.
            </div>
          ) : (
            telemetry.map((entry) => {
              const isExpanded = expandedId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#151D2F] overflow-hidden"
                >
                  <button
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono">
                        {entry.method}
                      </span>
                      <span className="text-xs font-mono text-slate-800 dark:text-slate-100 truncate">
                        {entry.endpoint}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          entry.ok
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {entry.status || 'ERR'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {entry.serverProcessMs ? `${entry.serverProcessMs}ms` : `${entry.durationMs}ms`}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-3 pb-3 pt-1 border-t border-slate-200 dark:border-[#27354E] space-y-2 text-[11px] font-mono">
                      <div className="flex flex-wrap gap-2 text-[10px] text-slate-500">
                        <span>Saat: {entry.timestamp}</span>
                        {entry.requestId && <span>ReqID: {entry.requestId}</span>}
                      </div>
                      {entry.requestBody !== undefined && (
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Request JSON</div>
                          <pre className="p-2 rounded-lg bg-slate-900 text-emerald-300 overflow-x-auto max-h-40 text-[10px]">
                            {JSON.stringify(entry.requestBody, null, 2)}
                          </pre>
                        </div>
                      )}
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Response JSON</div>
                        <pre className="p-2 rounded-lg bg-slate-900 text-sky-300 overflow-x-auto max-h-56 text-[10px]">
                          {JSON.stringify(entry.responseBody, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
};
