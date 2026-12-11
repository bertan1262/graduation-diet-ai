import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Clock,
  Loader2,
  RefreshCw,
  Sparkles,
  UtensilsCrossed,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { MealPlanDay, MealSlotId } from '../api/types';
import { useApp } from '../context/AppContext';
import { DonutChart } from '../components/DonutChart';
import { NewPlanModal } from '../components/plan/NewPlanModal';
import { formatPortions } from '../components/plan/planHelpers';

const CATEGORY_TABS = [
  { id: 'all', label: 'Tümü' },
  { id: 'sut', label: 'Süt' },
  { id: 'et', label: 'Et & Yumurta' },
  { id: 'ekmek', label: 'Ekmek & Tahıl' },
  { id: 'sebze', label: 'Sebze & Meyve' },
  { id: 'yag', label: 'Yağlar' },
];

export const PlanScreen: React.FC = () => {
  const {
    clinicalResult,
    foodsCatalog,
    exchangeCounts,
    setExchangeCounts,
    exchangeResult,
    recalculateExchanges,
    mealDistribution,
    runAutoDistribute,
    updateMatrixCell,
    polishedMeals,
    polishedNotes,
    isPolishingMenu,
    polishMenuWithAI,
    activeDietPlan,
    todayCompletions,
    dietPlanStatus,
    dietPlanError,
    clearDietPlanError,
    regeneratingSlotId,
    generateDietPlan,
    regeneratePlanSlot,
    markSlotEaten,
    unmarkSlotEaten,
    getClinicalRisks,
  } = useApp();

  const [subTab, setSubTab] = useState<'exchanges' | 'weekly'>('exchanges');
  const [category, setCategory] = useState<string>('all');
  const [weeklyPlan, setWeeklyPlan] = useState<MealPlanDay[]>([]);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [loadingWeekly, setLoadingWeekly] = useState<boolean>(false);
  const [weeklyError, setWeeklyError] = useState<string | null>(null);
  const [newPlanModalOpen, setNewPlanModalOpen] = useState<boolean>(false);

  const loadWeeklyPlan = async () => {
    setLoadingWeekly(true);
    setWeeklyError(null);
    try {
      const days = await api.getMealPlan();
      setWeeklyPlan(days);
    } catch (err) {
      setWeeklyError(err instanceof Error ? err.message : 'Haftalık plan yüklenemedi.');
    } finally {
      setLoadingWeekly(false);
    }
  };

  useEffect(() => {
    if (subTab === 'weekly' && weeklyPlan.length === 0) {
      void loadWeeklyPlan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const foods = foodsCatalog?.foods ?? [];
  const filteredFoods = category === 'all' ? foods : foods.filter((f) => f.category === category);
  const presets = foodsCatalog?.calorie_presets ?? [];
  const targetKcal = Math.round(clinicalResult?.target_calories ?? 1800);

  const handleCountChange = (fid: string, val: number) => {
    const clean = Math.max(0, Number(val.toFixed(1)));
    const next = { ...exchangeCounts, [fid]: clean };
    setExchangeCounts(next);
    void recalculateExchanges(next);
  };

  const handleApplyPreset = async (counts: Record<string, number>) => {
    setExchangeCounts(counts);
    await recalculateExchanges(counts);
    await runAutoDistribute(counts);
  };

  const warningsByFood = new Map<string, { text: string; is_positive: boolean }[]>();
  (exchangeResult?.warnings ?? []).forEach((w) => {
    const arr = warningsByFood.get(w.food_id) ?? [];
    arr.push({ text: w.text, is_positive: w.is_positive });
    warningsByFood.set(w.food_id, arr);
  });

  const activeDay = weeklyPlan[selectedDayIdx];

  const handleGenerateNewPlan = async (opts: { targetKcal: number; styleNote?: string }) => {
    const res = await generateDietPlan(opts);
    if (res) setNewPlanModalOpen(false);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top Section: Klinik Günlük Diyet Planım */}
      <section className="rounded-3xl bg-white dark:bg-[#151D2F] border border-emerald-500/30 p-4 shadow-xs space-y-3.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Klinik Günlük Diyet Planım
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activeDietPlan
                  ? `${activeDietPlan.title} • ${Math.round(activeDietPlan.target_kcal)} kcal`
                  : 'Türk Besin Değişim Listesi uyumlu 6 öğünlük kişisel plan'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setNewPlanModalOpen(true)}
            disabled={dietPlanStatus === 'generating'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            {dietPlanStatus === 'generating' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Yeni Plan Oluştur
          </button>
        </div>

        {dietPlanError && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span className="break-words">{dietPlanError}</span>
            </div>
            <button
              type="button"
              onClick={clearDietPlanError}
              aria-label="Hata mesajını kapat"
              className="p-1 rounded-lg hover:bg-rose-500/15 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {dietPlanStatus === 'generating' && !activeDietPlan ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-4 flex items-center gap-3">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-500 shrink-0" />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Kişisel günlük diyet planın hazırlanıyor...
            </span>
          </div>
        ) : !activeDietPlan ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B]/80 border border-dashed border-slate-300 dark:border-[#27354E] p-4 text-center space-y-2.5">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Henüz aktif bir günlük diyet planın yok. Kalori hedefine ve klinik profiline göre 6 öğünlük plan oluşturabilirsin.
            </p>
            <button
              type="button"
              onClick={() => setNewPlanModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Kişisel Günlük Plan Oluştur
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {activeDietPlan.summary && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeDietPlan.summary}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {activeDietPlan.slots.map((slot) => {
                const isDone = Boolean(todayCompletions[slot.slot_id]);
                const isRegen = regeneratingSlotId === slot.slot_id;
                return (
                  <div
                    key={slot.slot_id}
                    className={`rounded-2xl border p-3 space-y-2.5 transition ${
                      isDone
                        ? 'bg-emerald-500/5 border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'bg-slate-50 dark:bg-[#1E293B]/80 border-slate-200 dark:border-[#27354E]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                            <Clock className="w-2.5 h-2.5" />
                            {slot.time}
                          </span>
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {slot.label}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {Math.round(slot.target_kcal)} kcal • P:{Math.round(slot.protein_g)}g • KH:{Math.round(slot.carbs_g)}g • Y:{Math.round(slot.fat_g)}g
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            isDone ? unmarkSlotEaten(slot.slot_id) : markSlotEaten(slot.slot_id)
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                            isDone
                              ? 'bg-emerald-500 text-white'
                              : 'bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {isDone ? 'Yendi' : 'Yedim'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void regeneratePlanSlot(slot.slot_id)}
                          disabled={isRegen}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-500 disabled:opacity-40 transition cursor-pointer"
                          title="Bu öğün için eşdeğer alternatif üret"
                        >
                          {isRegen ? (
                            <Loader2 className="w-3 h-3 animate-spin text-emerald-500" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          Değiştir
                        </button>
                      </div>
                    </div>

                    <ul className="space-y-1">
                      {slot.instructions.map((line, i) => (
                        <li
                          key={i}
                          className="text-xs text-slate-700 dark:text-slate-200 leading-snug flex items-start gap-1.5"
                        >
                          <span className="text-emerald-500 font-bold shrink-0">•</span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>

                    {slot.exchanges.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {slot.exchanges.map((ex) => (
                          <span
                            key={`${slot.slot_id}-${ex.food_id}`}
                            className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#151D2F] border border-slate-200/80 dark:border-[#27354E] text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                          >
                            {ex.label} × {formatPortions(ex.portions)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {activeDietPlan.tips.length > 0 && (
              <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/20 p-3 space-y-1">
                <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                  Diyetisyen İpuçları
                </div>
                <ul className="space-y-1">
                  {activeDietPlan.tips.map((tip, idx) => (
                    <li
                      key={idx}
                      className="text-[11px] text-slate-700 dark:text-slate-300 flex items-start gap-1.5"
                    >
                      <span className="text-emerald-500 font-bold">•</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Segmented Switcher */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E]">
        <button
          onClick={() => setSubTab('exchanges')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            subTab === 'exchanges'
              ? 'bg-emerald-500 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          ⚖️ Değişim & 6-Öğün (diet_app)
        </button>
        <button
          onClick={() => setSubTab('weekly')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            subTab === 'weekly'
              ? 'bg-emerald-500 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          📅 7 Günlük Yemek Planı
        </button>
      </div>

      {subTab === 'weekly' ? (
        <div className="space-y-4">
          {weeklyError && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
              {weeklyError}
            </div>
          )}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-extrabold">Haftalık Plan (`GET /nutrition/meal-plan`)</h3>
            </div>
            <button
              onClick={() => void loadWeeklyPlan()}
              className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingWeekly ? 'animate-spin' : ''}`} /> Yenile
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {weeklyPlan.map((d, idx) => (
              <button
                key={d.dayName}
                onClick={() => setSelectedDayIdx(idx)}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                  idx === selectedDayIdx
                    ? 'bg-emerald-500 text-white border-emerald-500'
                    : 'bg-white dark:bg-[#151D2F] border-slate-200 dark:border-[#27354E]'
                }`}
              >
                {d.dayName}
              </button>
            ))}
          </div>

          {activeDay && (
            <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-extrabold">{activeDay.dayName}</h4>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold">
                  Hedef: {activeDay.targetCalories} kcal
                </span>
              </div>
              {[
                { label: '🌅 Kahvaltı', text: activeDay.breakfast },
                { label: '☀️ Öğle', text: activeDay.lunch },
                { label: '🌙 Akşam', text: activeDay.dinner },
                { label: '🥜 Ara Öğünler', text: activeDay.snacks.join(' • ') },
              ].map((m) => (
                <div key={m.label} className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">{m.label}</div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{m.text}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sticky Calorie & Macro Progress Summary */}
          <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Değişim Toplamı / Hedef</div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white">
                  <span className="text-emerald-500">{Math.round(exchangeResult?.kcal ?? 0)}</span> / {targetKcal} kcal
                </div>
              </div>
              {exchangeResult?.remaining_kcal !== null && exchangeResult?.remaining_kcal !== undefined && (
                <span
                  className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                    Math.abs(exchangeResult.remaining_kcal) <= 50
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : exchangeResult.remaining_kcal > 0
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {exchangeResult.remaining_kcal >= 0
                    ? `${Math.round(exchangeResult.remaining_kcal)} kcal kaldı`
                    : `${Math.abs(Math.round(exchangeResult.remaining_kcal))} kcal fazla`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-amber-500/10 p-2">
                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">Karbonhidrat</div>
                <div className="font-extrabold">
                  {exchangeResult?.carb ?? 0}g (%{exchangeResult?.carb_pct ?? 0})
                </div>
              </div>
              <div className="rounded-xl bg-blue-500/10 p-2">
                <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">Protein</div>
                <div className="font-extrabold">
                  {exchangeResult?.protein ?? 0}g (%{exchangeResult?.protein_pct ?? 0})
                </div>
              </div>
              <div className="rounded-xl bg-pink-500/10 p-2">
                <div className="text-[10px] text-pink-600 dark:text-pink-400 font-bold">Yağ</div>
                <div className="font-extrabold">
                  {exchangeResult?.fat ?? 0}g (%{exchangeResult?.fat_pct ?? 0})
                </div>
              </div>
            </div>

            {/* Calorie Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500">Hazır Kalori Şablonları (diet_app)</div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {presets.map((p) => (
                  <button
                    key={p.kcal}
                    onClick={() => void handleApplyPreset(p.exchange_counts)}
                    className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-[#1E293B] hover:bg-emerald-500 hover:text-white transition"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Stage 2: Exchange Cards */}
          <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-extrabold">2. Besin Değişimleri</h3>
              <div className="flex gap-1.5 overflow-x-auto">
                {CATEGORY_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setCategory(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      category === t.id
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {filteredFoods.map((food) => {
                const count = exchangeCounts[food.id] ?? 0;
                const warns = warningsByFood.get(food.id) ?? [];
                return (
                  <div
                    key={food.id}
                    className="rounded-2xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{ backgroundColor: food.color_hex }}
                        />
                        {food.label}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">{food.kcal} kcal</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() => handleCountChange(food.id, count - 0.5)}
                        className="w-8 h-8 rounded-xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] font-extrabold text-sm hover:border-rose-500"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={count}
                        onChange={(e) => handleCountChange(food.id, Number(e.target.value) || 0)}
                        className="w-14 text-center rounded-xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] py-1 text-xs font-extrabold"
                      />
                      <button
                        onClick={() => handleCountChange(food.id, count + 0.5)}
                        className="w-8 h-8 rounded-xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] font-extrabold text-sm hover:border-emerald-500"
                      >
                        +
                      </button>
                    </div>

                    {warns.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {warns.map((w, idx) => (
                          <div
                            key={idx}
                            className={`text-[10px] font-semibold leading-tight ${
                              w.is_positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {w.is_positive ? '💡' : '⚠️'} {w.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stage 3: 6-Slot Meal Distribution + SVG Donuts */}
          <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-extrabold">3. 6 Öğüne Dağıtım & Dairesel Oranlama</h3>
                <p className="text-[11px] text-slate-500">Largest Remainder 0.5 porsiyon algoritması (`POST /nutrition/distribute-meals`)</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void runAutoDistribute()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Otomatik Dağıt
                </button>
                <button
                  onClick={() => void polishMenuWithAI()}
                  disabled={isPolishingMenu}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 disabled:opacity-50 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {isPolishingMenu ? 'Menü...' : 'AI Türkçe Menü'}
                </button>
              </div>
            </div>

            {mealDistribution && Object.keys(mealDistribution.remaining_pool).length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-600 dark:text-amber-400 font-semibold">
                Dağıtılmayan havuz:{' '}
                {Object.entries(mealDistribution.remaining_pool)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(', ')}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(mealDistribution?.slots ?? []).map((slot) => {
                const polished = polishedMeals[slot.slot_id] ?? [];
                return (
                  <div
                    key={slot.slot_id}
                    className="rounded-2xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold">{slot.short_label}</div>
                        <div className="text-[10px] text-slate-400">{slot.default_time}</div>
                      </div>
                      <button
                        onClick={() => void polishMenuWithAI(slot.slot_id as MealSlotId)}
                        disabled={isPolishingMenu || slot.items.length === 0}
                        className="p-1.5 rounded-lg bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] disabled:opacity-40"
                        title="Bu öğünü AI ile yenile"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-3">
                      <DonutChart
                        size={74}
                        strokeWidth={9}
                        slices={slot.items.map((it) => ({
                          label: it.label,
                          value: it.portions,
                          color: it.color_hex,
                        }))}
                        centerTop={`${Math.round(slot.total_kcal)}`}
                        centerBottom="kcal"
                      />
                      <div className="flex-1 space-y-1 text-[11px]">
                        {slot.items.length === 0 ? (
                          <span className="text-slate-400 italic">Besin yok</span>
                        ) : (
                          slot.items.map((it) => (
                            <div key={it.food_id} className="flex items-center justify-between gap-1">
                              <span className="flex items-center gap-1 truncate">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: it.color_hex }}
                                />
                                {it.label}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={it.portions}
                                  onChange={(e) =>
                                    void updateMatrixCell(
                                      slot.slot_id as MealSlotId,
                                      it.food_id,
                                      Number(e.target.value) || 0
                                    )
                                  }
                                  className="w-11 text-center rounded bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-[10px] font-bold py-0.5"
                                />
                                <span className="text-[10px] text-slate-400">%{Math.round(it.percentage)}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {polished.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-[#27354E] space-y-0.5">
                        <div className="text-[10px] font-bold text-purple-500">✨ AI Türkçe Menü</div>
                        {polished.map((line, i) => (
                          <div key={i} className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                            • {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {polishedNotes && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-700 dark:text-amber-300">
                <strong>📋 Klinik Diyetisyen Notu:</strong> {polishedNotes}
              </div>
            )}
          </div>
        </div>
      )}

      <NewPlanModal
        open={newPlanModalOpen}
        onClose={() => setNewPlanModalOpen(false)}
        defaultTargetKcal={targetKcal}
        clinicalRisks={getClinicalRisks()}
        isGenerating={dietPlanStatus === 'generating'}
        onGenerate={handleGenerateNewPlan}
      />
    </div>
  );
};
