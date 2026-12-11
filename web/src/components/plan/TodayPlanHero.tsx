import React from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import type { DietPlan, MealSlotId } from '../../api/types';
import { formatPortions, getCurrentOrNextSlot } from './planHelpers';

interface TodayPlanHeroProps {
  plan: DietPlan | null;
  status: 'idle' | 'generating' | 'error';
  completions: Partial<Record<MealSlotId, string>>;
  regeneratingSlotId: MealSlotId | null;
  onMarkEaten: (slotId: MealSlotId) => void;
  onRegenerateSlot: (slotId: MealSlotId) => void;
  onOpenNewPlan: () => void;
}

export const TodayPlanHero: React.FC<TodayPlanHeroProps> = ({
  plan,
  status,
  completions,
  regeneratingSlotId,
  onMarkEaten,
  onRegenerateSlot,
  onOpenNewPlan,
}) => {
  // Loading skeleton while generating initial plan
  if (status === 'generating' && !plan) {
    return (
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-emerald-500/30 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-500">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
              Kişisel günlük planın hazırlanıyor...
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Besin değişimleri hesaplanıyor ve 6 öğüne dağıtılıyor.
            </div>
          </div>
        </div>
        <div className="space-y-2.5 animate-pulse">
          <div className="h-4 w-2/3 rounded-lg bg-slate-200 dark:bg-[#1E293B]" />
          <div className="h-3 w-full rounded-lg bg-slate-100 dark:bg-[#1E293B]" />
          <div className="h-3 w-5/6 rounded-lg bg-slate-100 dark:bg-[#1E293B]" />
        </div>
      </div>
    );
  }

  // Empty state CTA
  if (!plan) {
    return (
      <div className="rounded-3xl bg-gradient-to-br from-emerald-500/12 via-teal-500/5 to-white dark:from-emerald-500/15 dark:via-emerald-950/20 dark:to-[#151D2F] border border-emerald-500/30 p-5 shadow-xs space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold uppercase tracking-wide">
              Bugünün Planı
            </span>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Henüz günlük diyet planın yok
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Kalori hedefine ve klinik profiline göre Türk Besin Değişim Listesi uyumlu 6 öğünlük kişisel planını tek tıkla oluştur.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewPlan}
          className="w-full py-2.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Kişisel Planını Oluştur
        </button>
      </div>
    );
  }

  const totalSlots = plan.slots.length;
  const completedCount = plan.slots.filter((s) => Boolean(completions[s.slot_id])).length;
  const nextSlot = getCurrentOrNextSlot(plan.slots, completions);
  const allDone = totalSlots > 0 && completedCount === totalSlots;
  const isRegeneratingNext = nextSlot !== null && regeneratingSlotId === nextSlot.slot_id;

  return (
    <div className="rounded-3xl bg-gradient-to-br from-emerald-500/10 via-white to-white dark:from-emerald-500/15 dark:via-[#151D2F] dark:to-[#151D2F] border border-emerald-500/30 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header metadata */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold uppercase tracking-wide">
              Bugünün Planı
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-[10px] font-bold">
              {Math.round(plan.target_kcal)} kcal
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                plan.ai_available
                  ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                  : 'bg-slate-100 dark:bg-[#1E293B] text-slate-500 dark:text-slate-400'
              }`}
            >
              <Sparkles className="w-2.5 h-2.5" />
              {plan.ai_available ? 'AI Kişiselleştirildi' : 'Klinik Şablon'}
            </span>
          </div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            {plan.title}
          </h2>
        </div>

        <div className="px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold shrink-0">
          {completedCount}/{totalSlots} öğün
        </div>
      </div>

      {/* Celebratory all-done state OR Next/Current Slot Highlight */}
      {allDone ? (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
              Harika! Bugünün tüm öğünlerini tamamladın.
            </div>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
              Su hedefini tamamlamayı unutma ve dilersen danışmana günlük özetini yorumlat.
            </p>
          </div>
        </div>
      ) : (
        nextSlot && (
          <div className="rounded-2xl bg-white/90 dark:bg-[#0F172A]/80 border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500 text-white text-[11px] font-extrabold">
                  <Clock className="w-3 h-3" />
                  {nextSlot.time}
                </span>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    Sıradaki Öğün
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {nextSlot.label}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-sm font-extrabold text-amber-600 dark:text-amber-400">
                  {Math.round(nextSlot.target_kcal)} kcal
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  P:{Math.round(nextSlot.protein_g)}g • KH:{Math.round(nextSlot.carbs_g)}g • Y:{Math.round(nextSlot.fat_g)}g
                </div>
              </div>
            </div>

            {/* Natural Turkish instructions */}
            <ul className="space-y-1.5">
              {nextSlot.instructions.map((line, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {/* Compact exchange badges */}
            {nextSlot.exchanges.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {nextSlot.exchanges.map((ex) => (
                  <span
                    key={`${nextSlot.slot_id}-${ex.food_id}`}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 text-[10px] font-semibold"
                  >
                    {ex.label} × {formatPortions(ex.portions)}
                  </span>
                ))}
              </div>
            )}

            {/* Instant slot actions */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onMarkEaten(nextSlot.slot_id)}
                disabled={isRegeneratingNext}
                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Yedim ✓
              </button>
              <button
                type="button"
                onClick={() => onRegenerateSlot(nextSlot.slot_id)}
                disabled={isRegeneratingNext || status === 'generating'}
                className="py-2.5 px-3.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {isRegeneratingNext ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Değiştir
              </button>
            </div>
          </div>
        )
      )}

      {plan.summary && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          {plan.summary}
        </p>
      )}
    </div>
  );
};
