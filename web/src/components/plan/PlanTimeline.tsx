import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { DietPlan, MealSlotId } from '../../api/types';
import { formatPortions, getCurrentOrNextSlot } from './planHelpers';

interface PlanTimelineProps {
  plan: DietPlan;
  completions: Partial<Record<MealSlotId, string>>;
  regeneratingSlotId: MealSlotId | null;
  onMarkEaten: (slotId: MealSlotId) => void;
  onUnmarkEaten: (slotId: MealSlotId) => void;
  onRegenerateSlot: (slotId: MealSlotId) => void;
}

export const PlanTimeline: React.FC<PlanTimelineProps> = ({
  plan,
  completions,
  regeneratingSlotId,
  onMarkEaten,
  onUnmarkEaten,
  onRegenerateSlot,
}) => {
  const nextSlot = getCurrentOrNextSlot(plan.slots, completions);
  const [expandedOverrides, setExpandedOverrides] = useState<Partial<Record<MealSlotId, boolean>>>({});

  const completedCount = plan.slots.filter((s) => Boolean(completions[s.slot_id])).length;
  const pct = plan.slots.length > 0 ? Math.round((completedCount / plan.slots.length) * 100) : 0;

  const isExpanded = (slotId: MealSlotId, isDone: boolean) => {
    if (expandedOverrides[slotId] !== undefined) return Boolean(expandedOverrides[slotId]);
    // Auto-expand undone slots so the user sees what to do immediately; collapse completed ones cleanly
    return !isDone;
  };

  const toggleExpand = (slotId: MealSlotId, currentExpanded: boolean) => {
    setExpandedOverrides((prev) => ({ ...prev, [slotId]: !currentExpanded }));
  };

  return (
    <section className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Yapman Gerekenler
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              6 öğünlük klinik beslenme akışı
            </p>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
            {completedCount}/{plan.slots.length} tamamlandı
          </div>
          <div className="text-[10px] text-slate-400">%{pct}</div>
        </div>
      </div>

      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#1E293B] overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="space-y-2.5">
        {plan.slots.map((slot) => {
          const isDone = Boolean(completions[slot.slot_id]);
          const isCurrent = nextSlot?.slot_id === slot.slot_id;
          const isRegenerating = regeneratingSlotId === slot.slot_id;
          const open = isExpanded(slot.slot_id, isDone);

          return (
            <div
              key={slot.slot_id}
              className={`rounded-2xl border p-3 transition ${
                isDone
                  ? 'bg-emerald-500/5 border-emerald-500/25 dark:bg-emerald-500/10'
                  : isCurrent
                  ? 'bg-slate-50/90 dark:bg-[#1E293B]/90 border-emerald-500/50 ring-1 ring-emerald-500/20'
                  : 'bg-slate-50 dark:bg-[#1E293B]/60 border-slate-200/80 dark:border-[#27354E]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => (isDone ? onUnmarkEaten(slot.slot_id) : onMarkEaten(slot.slot_id))}
                    aria-label={isDone ? `${slot.label} işaretini kaldır` : `${slot.label} yedim olarak işaretle`}
                    className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition cursor-pointer ${
                      isDone
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-slate-300 dark:border-slate-500 hover:border-emerald-500 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleExpand(slot.slot_id, open)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <Clock className="w-3 h-3" />
                        {slot.time}
                      </span>
                      <span
                        className={`text-xs font-extrabold ${
                          isDone
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {slot.label}
                      </span>
                      {isCurrent && !isDone && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-extrabold">
                          Sıradaki
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {Math.round(slot.target_kcal)} kcal • P:{Math.round(slot.protein_g)}g • KH:{Math.round(slot.carbs_g)}g • Y:{Math.round(slot.fat_g)}g
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => (isDone ? onUnmarkEaten(slot.slot_id) : onMarkEaten(slot.slot_id))}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                      isDone
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-rose-500/15 hover:text-rose-600'
                        : 'bg-emerald-500 text-white hover:bg-emerald-600'
                    }`}
                  >
                    {isDone ? 'Yendi ✓' : 'Yedim'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onRegenerateSlot(slot.slot_id)}
                    disabled={isRegenerating}
                    aria-label={`${slot.label} öğününü değiştir`}
                    title="Alternatif öğün öner"
                    className="p-1.5 rounded-xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-slate-600 dark:text-slate-300 hover:text-emerald-500 hover:border-emerald-500/40 disabled:opacity-40 transition cursor-pointer"
                  >
                    {isRegenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleExpand(slot.slot_id, open)}
                    aria-label={open ? 'Detayı gizle' : 'Detayı göster'}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {open && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-[#27354E] pl-8 space-y-2">
                  <ul className="space-y-1">
                    {slot.instructions.map((line, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed flex items-start gap-1.5"
                      >
                        <span className="text-emerald-500 font-bold shrink-0">•</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>

                  {slot.exchanges.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {slot.exchanges.map((ex) => (
                        <span
                          key={`${slot.slot_id}-${ex.food_id}`}
                          className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#151D2F] border border-slate-200/80 dark:border-[#27354E] text-slate-600 dark:text-slate-300 text-[10px] font-semibold"
                        >
                          {ex.label} × {formatPortions(ex.portions)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
