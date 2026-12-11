import React, { useEffect, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { ClinicalRisksPayload } from '../../api/types';
import { CALORIE_PRESETS, STYLE_CHIPS, getClosestCaloriePreset } from './planHelpers';

interface NewPlanModalProps {
  open: boolean;
  onClose: () => void;
  defaultTargetKcal: number;
  clinicalRisks: ClinicalRisksPayload;
  isGenerating: boolean;
  onGenerate: (opts: { targetKcal: number; styleNote?: string }) => Promise<void>;
}

const RISK_LABELS: Record<keyof ClinicalRisksPayload, string> = {
  diabetes: 'Diyabet',
  cholesterol: 'Kolesterol',
  hypertension: 'Hipertansiyon',
  b12: 'B12 Eksikliği',
  iron: 'Demir Eksikliği',
  magnesium: 'Magnezyum Eksikliği',
};

export const NewPlanModal: React.FC<NewPlanModalProps> = ({
  open,
  onClose,
  defaultTargetKcal,
  clinicalRisks,
  isGenerating,
  onGenerate,
}) => {
  const [selectedKcal, setSelectedKcal] = useState<number>(() =>
    getClosestCaloriePreset(defaultTargetKcal)
  );
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState<string>('');

  useEffect(() => {
    if (open) {
      setSelectedKcal(getClosestCaloriePreset(defaultTargetKcal));
    }
  }, [open, defaultTargetKcal]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isGenerating, onClose]);

  if (!open) return null;

  const activeRiskNames = (Object.keys(clinicalRisks) as (keyof ClinicalRisksPayload)[])
    .filter((k) => clinicalRisks[k])
    .map((k) => RISK_LABELS[k]);

  const toggleChip = (chip: string) => {
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parts = [...selectedChips, customNote.trim()].filter(Boolean);
    const combinedNote = parts.join(', ').slice(0, 200);
    await onGenerate({
      targetKcal: selectedKcal,
      styleNote: combinedNote || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-plan-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isGenerating) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="new-plan-modal-title"
                className="text-sm font-extrabold text-slate-900 dark:text-white"
              >
                Yeni Günlük Plan Oluştur
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Profil hedefin: ~{Math.round(defaultTargetKcal)} kcal
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            aria-label="Kapat"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Calorie Presets */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
              Günlük Kalori Hedefi (kcal)
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {CALORIE_PRESETS.map((kcal) => {
                const active = selectedKcal === kcal;
                return (
                  <button
                    key={kcal}
                    type="button"
                    onClick={() => setSelectedKcal(kcal)}
                    className={`py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                        : 'bg-slate-50 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#27354E] hover:border-emerald-500/50'
                    }`}
                  >
                    {kcal}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Style Chips */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
              Beslenme Tarzı (Opsiyonel)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_CHIPS.map((chip) => {
                const active = selectedChips.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleChip(chip)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500'
                        : 'bg-slate-50 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#27354E] hover:border-emerald-500/40'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="plan-custom-note"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-200"
            >
              Özel Not / Tercih
            </label>
            <input
              id="plan-custom-note"
              type="text"
              maxLength={180}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Örn: Akşam hafif olsun, balık sevmiyorum..."
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Active Clinical Context */}
          {activeRiskNames.length > 0 && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 space-y-1">
              <div className="text-[10px] font-extrabold text-amber-700 dark:text-amber-300 uppercase">
                Dikkate Alınacak Klinik Profil
              </div>
              <div className="flex flex-wrap gap-1">
                {activeRiskNames.map((name) => (
                  <span
                    key={name}
                    className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[10px] font-bold"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isGenerating}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition cursor-pointer"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={isGenerating}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Plan Oluşturuluyor...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Planı Oluştur ({selectedKcal} kcal)
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
