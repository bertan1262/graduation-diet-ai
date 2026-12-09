import React from 'react';
import { ArrowRight, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CalculationBasis, MealSlotId } from '../api/types';

interface ChatWorkflowCardProps {
  stage: 1 | 2 | 3 | 4;
  activeStage: number | null;
  onAdvance: (nextStage: 1 | 2 | 3 | 4) => void;
}

export const ChatWorkflowCard: React.FC<ChatWorkflowCardProps> = ({
  stage,
  activeStage,
  onAdvance,
}) => {
  const {
    profileInput,
    setProfileInput,
    clinicalResult,
    recalculateClinical,
    foodsCatalog,
    exchangeCounts,
    setExchangeCounts,
    exchangeResult,
    recalculateExchanges,
    mealDistribution,
    runAutoDistribute,
    polishedMeals,
    polishedNotes,
    isPolishingMenu,
    polishMenuWithAI,
    setActiveTab,
  } = useApp();

  const isActive = activeStage === stage;
  const isCompleted = activeStage !== null && activeStage > stage;

  const badge = isCompleted ? (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
      Tamamlandı ✓
    </span>
  ) : isActive ? (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
      Aktif Adım
    </span>
  ) : null;

  if (stage === 1) {
    const updateAndCalc = (patch: Partial<typeof profileInput>) => {
      const next = { ...profileInput, ...patch };
      setProfileInput(next);
      void recalculateClinical(next);
    };

    return (
      <div className="rounded-2xl border border-blue-500/30 bg-white dark:bg-[#151D2F] p-3.5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400">
              Stage 1 / 4 — Antropometri & Hedef Kalori
            </span>
            {badge}
          </div>
          <button
            onClick={() => setActiveTab('profile')}
            className="text-[10px] font-semibold px-2 py-1 rounded-lg border border-slate-200 dark:border-[#27354E] hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Tam Editör
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Kilo (kg)</span>
            <input
              type="number"
              value={profileInput.weight_kg}
              onChange={(e) => updateAndCalc({ weight_kg: Number(e.target.value) || 0 })}
              className="w-full rounded-lg border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2 py-1.5 font-semibold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Boy (cm)</span>
            <input
              type="number"
              value={profileInput.height_cm}
              onChange={(e) => updateAndCalc({ height_cm: Number(e.target.value) || 0 })}
              className="w-full rounded-lg border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2 py-1.5 font-semibold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Yaş</span>
            <input
              type="number"
              value={profileInput.age}
              onChange={(e) => updateAndCalc({ age: Number(e.target.value) || 0 })}
              className="w-full rounded-lg border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2 py-1.5 font-semibold"
            />
          </label>
        </div>

        {clinicalResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-xl bg-slate-50 dark:bg-[#1E293B] p-2">
              <div className="text-[10px] text-slate-500">BKİ</div>
              <div className="font-extrabold text-blue-600 dark:text-blue-400">
                {clinicalResult.bmi} ({clinicalResult.bmi_category})
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#1E293B] p-2">
              <div className="text-[10px] text-slate-500">BMH ({clinicalResult.is_obese ? 'Mifflin' : 'Harris'})</div>
              <div className="font-extrabold text-purple-600 dark:text-purple-400">
                {Math.round(clinicalResult.bmr)} kcal
              </div>
            </div>
            <button
              onClick={() => updateAndCalc({ calculation_basis: 'current' as CalculationBasis })}
              className={`rounded-xl p-2 text-left border transition ${
                profileInput.calculation_basis === 'current'
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : 'border-transparent bg-slate-50 dark:bg-[#1E293B]'
              }`}
            >
              <div className="text-[10px] text-slate-500">Mevcut TDEE</div>
              <div className="font-extrabold text-emerald-600 dark:text-emerald-400">
                {Math.round(clinicalResult.tdee)} kcal
              </div>
            </button>
            <button
              onClick={() => updateAndCalc({ calculation_basis: 'adjusted' as CalculationBasis })}
              className={`rounded-xl p-2 text-left border transition ${
                profileInput.calculation_basis === 'adjusted'
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : 'border-transparent bg-slate-50 dark:bg-[#1E293B]'
              }`}
            >
              <div className="text-[10px] text-slate-500">
                {clinicalResult.is_obese ? 'Düzeltilmiş TDEE' : 'Pratik İdeal TDEE'}
              </div>
              <div className="font-extrabold text-teal-600 dark:text-teal-400">
                {Math.round(clinicalResult.practical_tdee)} kcal
              </div>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Hedef: <span className="text-emerald-500">{Math.round(clinicalResult?.target_calories ?? 1800)} kcal</span> • Su:{' '}
            <span className="text-cyan-500">{((clinicalResult?.recommended_water_ml ?? 2500) / 1000).toFixed(1)} L</span>
          </div>
          {isActive && (
            <button
              onClick={() => onAdvance(2)}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition"
            >
              Devam (Stage 2) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (stage === 2) {
    const foods = foodsCatalog?.foods ?? [];
    const presets = foodsCatalog?.calorie_presets ?? [];

    const applyPreset = (counts: Record<string, number>) => {
      setExchangeCounts(counts);
      void recalculateExchanges(counts);
    };

    const stepFood = (fid: string, delta: number) => {
      const next = {
        ...exchangeCounts,
        [fid]: Math.max(0, Number(((exchangeCounts[fid] ?? 0) + delta).toFixed(1))),
      };
      setExchangeCounts(next);
      void recalculateExchanges(next);
    };

    return (
      <div className="rounded-2xl border border-teal-500/30 bg-white dark:bg-[#151D2F] p-3.5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-teal-600 dark:text-teal-400">
              Stage 2 / 4 — Besin Değişim Tablosu
            </span>
            {badge}
          </div>
          <button
            onClick={() => setActiveTab('plan')}
            className="text-[10px] font-semibold px-2 py-1 rounded-lg border border-slate-200 dark:border-[#27354E]"
          >
            Tam Plan
          </button>
        </div>

        <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-[#1E293B] rounded-xl px-3 py-2">
          <div>
            <span className="font-extrabold text-teal-600 dark:text-teal-400">
              {Math.round(exchangeResult?.kcal ?? 0)}
            </span>{' '}
            / {Math.round(clinicalResult?.target_calories ?? 1800)} kcal
          </div>
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            KH %{exchangeResult?.carb_pct ?? 0} • P %{exchangeResult?.protein_pct ?? 0} • Y %{exchangeResult?.fat_pct ?? 0}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {presets.map((p) => (
            <button
              key={p.kcal}
              onClick={() => applyPreset(p.exchange_counts)}
              className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1E293B] hover:bg-teal-500 hover:text-white transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {foods.map((f) => {
            const val = exchangeCounts[f.id] ?? 0;
            return (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#1E293B] px-2 py-1.5 text-[11px]"
              >
                <span className="font-semibold truncate pr-1">{f.label}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => stepFood(f.id, -0.5)}
                    className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-700 font-bold hover:bg-rose-500 hover:text-white"
                  >
                    -
                  </button>
                  <span className="w-6 text-center font-bold">{val}</span>
                  <button
                    onClick={() => stepFood(f.id, 0.5)}
                    className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-700 font-bold hover:bg-emerald-500 hover:text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {isActive && (
          <div className="flex justify-end">
            <button
              onClick={async () => {
                await runAutoDistribute();
                onAdvance(3);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition"
            >
              6 Öğüne Dağıt (Stage 3) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  if (stage === 3) {
    const slots = mealDistribution?.slots ?? [];
    const remainingKeys = Object.keys(mealDistribution?.remaining_pool ?? {});

    return (
      <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-[#151D2F] p-3.5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
              Stage 3 / 4 — 6 Öğüne Otomatik Dağıtım
            </span>
            {badge}
          </div>
          <button
            onClick={() => void runAutoDistribute()}
            className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
          >
            <Wand2 className="w-3 h-3" /> Otomatik Dağıt
          </button>
        </div>

        <div className="text-[11px] font-semibold">
          {remainingKeys.length === 0 ? (
            <span className="text-emerald-500">✓ Tüm değişimler Largest Remainder ile %100 dağıtıldı (0 artık)</span>
          ) : (
            <span className="text-amber-500">Dağıtılmayan: {remainingKeys.join(', ')}</span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {slots.map((s) => (
            <div key={s.slot_id} className="rounded-xl bg-slate-50 dark:bg-[#1E293B] p-2 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold">{s.short_label}</span>
                <span className="font-bold text-indigo-500">{Math.round(s.total_kcal)} kcal</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {s.items.length === 0
                  ? '—'
                  : s.items.map((it) => `${it.portions} ${it.label}`).join(', ')}
              </div>
            </div>
          ))}
        </div>

        {isActive && (
          <div className="flex justify-end">
            <button
              onClick={() => onAdvance(4)}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition"
            >
              AI Türkçe Menü (Stage 4) <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  // Stage 4: AI Menu Polisher
  const slots = mealDistribution?.slots ?? [];
  return (
    <div className="rounded-2xl border border-purple-500/35 bg-white dark:bg-[#151D2F] p-3.5 space-y-3 shadow-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold text-purple-600 dark:text-purple-400">
            Stage 4 / 4 — AI Türkçe Menü Dönüştürücü
          </span>
          {badge}
        </div>
        <button
          onClick={() => void polishMenuWithAI()}
          disabled={isPolishingMenu}
          className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {isPolishingMenu ? 'Menü Hazırlanıyor...' : 'AI ile Türkçe Menü Oluştur'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {slots.map((s) => {
          const polished = polishedMeals[s.slot_id] ?? [];
          return (
            <div key={s.slot_id} className="rounded-xl bg-slate-50 dark:bg-[#1E293B] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">
                  {s.short_label} <span className="text-[10px] font-normal text-slate-400">({s.default_time})</span>
                </span>
                <button
                  onClick={() => void polishMenuWithAI(s.slot_id as MealSlotId)}
                  disabled={isPolishingMenu || s.items.length === 0}
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                  title="Sadece bu öğünü yenile"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              </div>
              {polished.length > 0 ? (
                <ul className="text-[11px] space-y-0.5 text-slate-700 dark:text-slate-200">
                  {polished.map((line, i) => (
                    <li key={i}>• {line}</li>
                  ))}
                </ul>
              ) : s.items.length > 0 ? (
                <div className="text-[11px] text-slate-500">
                  {s.items.map((it) => `${it.portions} porsiyon ${it.label}`).join(' • ')}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">—</div>
              )}
            </div>
          );
        })}
      </div>

      {polishedNotes && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
          📋 {polishedNotes}
        </div>
      )}
    </div>
  );
};
