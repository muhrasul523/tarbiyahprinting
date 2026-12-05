import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { BackgroundTaskItem } from '../../hooks/useBackgroundTasks';
import { PercentBar, TextShimmer, TypingDots } from './LoadingEffects';

interface BackgroundTaskTrayProps {
  tasks: BackgroundTaskItem[];
  onDismiss: (id: string) => void;
}

export const BackgroundTaskTray: React.FC<BackgroundTaskTrayProps> = ({ tasks, onDismiss }) => {
  return (
    <div
      className="no-print pointer-events-none fixed bottom-20 right-3 z-50 flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 sm:bottom-5 sm:right-5"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {tasks.map((task) => (
          <motion.div
            key={task.id}
            layout
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className={`pointer-events-auto rounded-2xl border p-3.5 shadow-xl backdrop-blur-md ${
              task.status === 'done'
                ? 'border-emerald-200 bg-white/95 dark:border-emerald-900/60 dark:bg-slate-900/95'
                : task.status === 'error'
                  ? 'border-red-200 bg-white/95 dark:border-red-900/60 dark:bg-slate-900/95'
                  : 'border-slate-200/90 bg-white/95 dark:border-slate-700/80 dark:bg-slate-900/95'
            }`}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                {task.status === 'running' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs">
                      <TypingDots className="text-[#1E2D7D] dark:text-blue-400" />
                      <TextShimmer className="truncate">{task.label}</TextShimmer>
                    </div>
                    <PercentBar percent={task.percent} compact showPercent />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Berjalan di latar belakang, Anda bisa langsung lanjut ke menu lain.
                    </p>
                  </div>
                )}

                {task.status === 'done' && (
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{task.doneLabel}</p>
                      <PercentBar percent={100} compact showPercent={false} tone="emerald" className="mt-1.5" />
                    </div>
                  </div>
                )}

                {task.status === 'error' && (
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D91B24]" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#D91B24]">Gagal memproses</p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {task.errorMessage || 'Silakan coba kembali.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onDismiss(task.id)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
