import React from 'react';
import { Scale } from 'lucide-react';
import type { DietPlan, LoggedMeal, MealSlotId } from '../../api/types';
import { SLOT_MEAL_TYPE } from './planHelpers';

interface PlanVsActualCardProps {
  plan: DietPlan;
  todayMeals: LoggedMeal[];
  completions: Partial<Record<MealSlotId, string>>;
}

interface MealBucket {
  key: LoggedMeal['mealType'];
  label: string;
  plannedKcal: number;
  actualKcal: number;
}

export const PlanVsActualCard: React.FC<PlanVsActualCardProps> = ({
  plan,
  todayMeals,
  completions,
}) => {
  const buckets: MealBucket[] = [
    { key: 'breakfast', label: 'Sabah Kahvaltısı', plannedKcal: 0, actualKcal: 0 },
    { key: 'lunch', label: 'Öğle Yemeği', plannedKcal: 0, actualKcal: 0 },
    { key: 'dinner', label: 'Akşam Yemeği', plannedKcal: 0, actualKcal: 0 },
    { key: 'snack', label: 'Ara Öğünler (3)', plannedKcal: 0, actualKcal: 0 },
  ];

  const byKey = new Map<LoggedMeal['mealType'], MealBucket>(buckets.map((b) => [b.key, b]));

  for (const slot of plan.slots) {
    const type = SLOT_MEAL_TYPE[slot.slot_id];
    const bucket = byKey.get(type);
    if (bucket) bucket.plannedKcal += Math.round(slot.target_kcal);
  }

  for (const meal of todayMeals) {
    const bucket = byKey.get(meal.mealType);
    if (bucket) bucket.actualKcal += Math.round(meal.calories);
  }

  const totalPlanned = buckets.reduce((acc, b) => acc + b.plannedKcal, 0) || Math.round(plan.target_kcal);
  const totalActual = buckets.reduce((acc, b) => acc + b.actualKcal, 0);
  const completedSlots = plan.slots.filter((s) => Boolean(completions[s.slot_id])).length;
  const slotAdherencePct = plan.slots.length > 0 ? Math.round((completedSlots / plan.slots.length) * 100) : 0;
  const kcalRatioPct = totalPlanned > 0 ? Math.min(100, Math.round((totalActual / totalPlanned) * 100)) : 0;

  return (
    <section className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Plan vs Gerçekleşen
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Öğün bazlı planlanan ve tüketilen kalori karşılaştırması
            </p>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
            Uyum %{slotAdherencePct}
          </div>
          <div className="text-[10px] text-slate-400">
            {totalActual} / {totalPlanned} kcal
          </div>
        </div>
      </div>

      {/* Overall Adherence Bar */}
      <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="text-slate-600 dark:text-slate-300">
            Genel Plan Uyumu ({completedSlots}/{plan.slots.length} öğün)
          </span>
          <span className="text-slate-800 dark:text-slate-100">
            Kalori: %{kcalRatioPct}
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 dark:bg-[#0F172A] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-indigo-500 transition-all duration-300"
            style={{ width: `${slotAdherencePct}%` }}
          />
        </div>
      </div>

      {/* Per-meal-group rows */}
      <div className="space-y-2.5">
        {buckets.map((bucket) => {
          const maxScale = Math.max(bucket.plannedKcal, bucket.actualKcal, 1);
          const plannedWidth = Math.round((bucket.plannedKcal / maxScale) * 100);
          const actualWidth = Math.round((bucket.actualKcal / maxScale) * 100);
          const diff = bucket.actualKcal - bucket.plannedKcal;
          const isOver = diff > Math.max(80, bucket.plannedKcal * 0.15);

          return (
            <div key={bucket.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">{bucket.label}</span>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    Plan: <strong className="text-slate-700 dark:text-slate-200">{bucket.plannedKcal}</strong>
                  </span>
                  <span
                    className={`font-extrabold ${
                      isOver
                        ? 'text-rose-500'
                        : bucket.actualKcal > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    Yenen: {bucket.actualKcal} kcal
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-slate-300 dark:bg-slate-600 transition-all"
                    style={{ width: `${plannedWidth}%` }}
                  />
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isOver ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${actualWidth}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-4 text-[10px] text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 inline-block" />
          Planlanan
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
          Gerçekleşen
        </span>
      </div>
    </section>
  );
};
