import React, { useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronDown,
  ChevronUp,
  Droplets,
  Flame,
  MessageSquareText,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DonutChart } from '../components/DonutChart';
import { TodayPlanHero } from '../components/plan/TodayPlanHero';
import { PlanTimeline } from '../components/plan/PlanTimeline';
import { PlanVsActualCard } from '../components/plan/PlanVsActualCard';
import { NewPlanModal } from '../components/plan/NewPlanModal';

const MEAL_TYPE_BADGE: Record<'breakfast' | 'lunch' | 'dinner' | 'snack', string> = {
  breakfast: 'Sabah',
  lunch: 'Öğle',
  dinner: 'Akşam',
  snack: 'Ara',
};

export const DashboardScreen: React.FC = () => {
  const {
    health,
    healthError,
    refreshHealth,
    clinicalResult,
    todayMeals,
    addLoggedMeal,
    removeLoggedMeal,
    waterIntakeMl,
    addWater,
    resetWater,
    buildDietContext,
    getClinicalRisks,
    setActiveTab,
    user,
    fullName,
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
    setPendingChatPrompt,
  } = useApp();

  const [quickMealName, setQuickMealName] = useState('');
  const [quickMealKcal, setQuickMealKcal] = useState('350');
  const [quickMealType, setQuickMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('snack');
  const [newPlanModalOpen, setNewPlanModalOpen] = useState(false);
  const [showClinicalDetails, setShowClinicalDetails] = useState(false);

  const ctx = buildDietContext();
  const waterGoal = clinicalResult?.recommended_water_ml ?? 2500;
  const waterPct = Math.min(100, Math.round((waterIntakeMl / waterGoal) * 100));
  const consumedPct = Math.min(100, Math.round((ctx.consumedCalories / Math.max(1, ctx.targetCalories)) * 100));

  const todayFormatted = new Date().toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    weekday: 'short',
  });

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const name = quickMealName.trim();
    const kcal = Math.max(0, Number(quickMealKcal) || 0);
    if (!name || kcal <= 0) return;
    addLoggedMeal({
      name,
      mealType: quickMealType,
      portionGrams: 180,
      calories: kcal,
      proteinGrams: Math.round((kcal * 0.3) / 4),
      carbsGrams: Math.round((kcal * 0.4) / 4),
      fatGrams: Math.round((kcal * 0.3) / 9),
    });
    setQuickMealName('');
  };

  const handleAskAdvisor = () => {
    setPendingChatPrompt('Bugünkü planımı değerlendirir misin?');
    setActiveTab('chat');
  };

  const handleGeneratePlan = async (opts: { targetKcal: number; styleNote?: string }) => {
    const result = await generateDietPlan(opts);
    if (result) {
      setNewPlanModalOpen(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Compact Greeting & Live Backend Status Strip */}
      <div className="rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {todayFormatted}
          </p>
          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
            Merhaba, {user ? `@${user.username}` : fullName}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
              health
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            <Server className="w-3 h-3" />
            {health ? 'Çevrimiçi' : 'Kapalı'}
          </span>
          {health && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                health.ai_service_reachable
                  ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              AI: {health.ai_service_reachable ? 'Aktif' : 'Yedek'}
            </span>
          )}
          <button
            type="button"
            onClick={() => void refreshHealth()}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-emerald-500 transition cursor-pointer"
            title="Bağlantıyı yenile"
            aria-label="Bağlantıyı yenile"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {healthError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{healthError}</span>
        </div>
      )}

      {dietPlanError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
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

      {/* 1. Bugünün Planı Hero */}
      <TodayPlanHero
        plan={activeDietPlan}
        status={dietPlanStatus}
        completions={todayCompletions}
        regeneratingSlotId={regeneratingSlotId}
        onMarkEaten={markSlotEaten}
        onRegenerateSlot={(slotId) => void regeneratePlanSlot(slotId)}
        onOpenNewPlan={() => setNewPlanModalOpen(true)}
      />

      {/* Primary Quick Action Bar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setNewPlanModalOpen(true)}
          className="py-2.5 px-3 rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] hover:border-emerald-500/60 text-xs font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="truncate">Yeni Plan Oluştur</span>
        </button>

        <button
          type="button"
          onClick={handleAskAdvisor}
          className="py-2.5 px-3 rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] hover:border-purple-500/60 text-xs font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
        >
          <MessageSquareText className="w-3.5 h-3.5 text-purple-500 shrink-0" />
          <span className="truncate">Danışmana Sor</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('camera')}
          className="py-2.5 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Tabak Tara</span>
        </button>
      </div>

      {/* 2. Section 1 — Yapman Gerekenler (6-Slot Timeline) */}
      {activeDietPlan && (
        <PlanTimeline
          plan={activeDietPlan}
          completions={todayCompletions}
          regeneratingSlotId={regeneratingSlotId}
          onMarkEaten={markSlotEaten}
          onUnmarkEaten={unmarkSlotEaten}
          onRegenerateSlot={(slotId) => void regeneratePlanSlot(slotId)}
        />
      )}

      {/* 3. Section 2 — Yaptıkların (Actual Logged Intake + Macros + Water + Logged Meals) */}
      <section className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Yaptıkların</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bugün kaydettiğin öğünler, makrolar ve su tüketimi
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-extrabold">
            {ctx.consumedCalories} / {ctx.targetCalories} kcal
          </span>
        </div>

        {/* Calorie Donut + Macros */}
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <DonutChart
            size={128}
            strokeWidth={13}
            slices={[
              { label: 'Alınan', value: ctx.consumedCalories, color: '#10B981' },
              { label: 'Kalan', value: ctx.remainingCalories, color: '#33415533' },
            ]}
            centerTop={`${ctx.remainingCalories}`}
            centerBottom="kcal kaldı"
          />

          <div className="flex-1 w-full space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-2">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">HEDEF</div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {ctx.targetCalories}
                </div>
              </div>
              <div className="rounded-2xl bg-amber-500/10 p-2">
                <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">ALINAN</div>
                <div className="text-sm font-extrabold text-amber-600 dark:text-amber-400">
                  {ctx.consumedCalories}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-500/10 p-2">
                <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">İLERLEME</div>
                <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                  %{consumedPct}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {[
                { label: 'Protein', cur: ctx.consumedProtein, target: ctx.targetProtein, color: '#3B82F6' },
                { label: 'Karbonhidrat', cur: ctx.consumedCarbs, target: ctx.targetCarbs, color: '#EAB308' },
                { label: 'Yağ', cur: ctx.consumedFat, target: ctx.targetFat, color: '#EC4899' },
              ].map((m) => {
                const pct = Math.min(100, Math.round((m.cur / Math.max(1, m.target)) * 100));
                return (
                  <div key={m.label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span className="text-slate-600 dark:text-slate-300">{m.label}</span>
                      <span className="text-slate-800 dark:text-slate-100">
                        {m.cur}g / {m.target}g
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-[#1E293B] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: m.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Compact Hydration Row */}
        <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B]/80 border border-slate-200/70 dark:border-[#27354E] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-cyan-500/15 flex items-center justify-center text-cyan-500">
                <Droplets className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">Su Takibi</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Hedef: {(waterGoal / 1000).toFixed(1)} L ({waterGoal} ml)
                </div>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs font-extrabold text-cyan-500">{waterIntakeMl} ml</span>
              <span className="text-[10px] text-slate-400 ml-1.5">%{waterPct}</span>
            </div>
          </div>

          <div className="h-2 rounded-full bg-slate-200/80 dark:bg-[#0F172A] overflow-hidden">
            <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${waterPct}%` }} />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => addWater(250)}
              className="flex-1 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-[11px] font-bold hover:bg-cyan-500 hover:text-white transition cursor-pointer"
            >
              +250 ml
            </button>
            <button
              type="button"
              onClick={() => addWater(500)}
              className="flex-1 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-[11px] font-bold hover:bg-cyan-500 hover:text-white transition cursor-pointer"
            >
              +500 ml
            </button>
            <button
              type="button"
              onClick={resetWater}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#151D2F] text-slate-500 text-[11px] font-semibold hover:text-rose-500 transition cursor-pointer"
            >
              Sıfırla
            </button>
          </div>
        </div>

        {/* Logged Meals + Quick Add */}
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-[#27354E]">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              Kaydedilen Öğünler ({todayMeals.length})
            </h4>
          </div>

          <form onSubmit={handleQuickAdd} className="grid grid-cols-12 gap-2">
            <input
              type="text"
              placeholder="Hızlı öğün ekle (örn. Mercimek Çorbası)"
              value={quickMealName}
              onChange={(e) => setQuickMealName(e.target.value)}
              className="col-span-6 rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs"
            />
            <input
              type="number"
              placeholder="kcal"
              value={quickMealKcal}
              onChange={(e) => setQuickMealKcal(e.target.value)}
              className="col-span-2 rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2 py-2 text-xs font-bold"
            />
            <select
              value={quickMealType}
              onChange={(e) => setQuickMealType(e.target.value as typeof quickMealType)}
              className="col-span-2 rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-1.5 py-2 text-[11px]"
            >
              <option value="breakfast">Sabah</option>
              <option value="lunch">Öğle</option>
              <option value="dinner">Akşam</option>
              <option value="snack">Ara</option>
            </select>
            <button
              type="submit"
              aria-label="Hızlı öğün ekle"
              className="col-span-2 rounded-xl bg-emerald-500 text-white font-bold flex items-center justify-center hover:bg-emerald-600 transition cursor-pointer"
              title="Ekle"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {todayMeals.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B]/60 px-3 py-4 text-center text-xs text-slate-400">
              Henüz bugün için kaydedilmiş öğün yok. Yukarıdaki planından &quot;Yedim ✓&quot; diyerek veya hızlı ekleyerek başla.
            </div>
          ) : (
            <div className="space-y-2">
              {todayMeals.map((meal) => (
                <div
                  key={meal.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-[#151D2F] text-slate-600 dark:text-slate-300 text-[10px] font-bold shrink-0">
                        {MEAL_TYPE_BADGE[meal.mealType]}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {meal.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {meal.loggedAt} • P:{meal.proteinGrams}g • KH:{meal.carbsGrams}g • Y:{meal.fatGrams}g
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-extrabold text-amber-500">{meal.calories} kcal</span>
                    <button
                      type="button"
                      onClick={() => removeLoggedMeal(meal.id)}
                      aria-label={`${meal.name} öğününü sil`}
                      className="p-1.5 text-slate-400 hover:text-rose-500 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Plan vs Gerçekleşen Comparison Card */}
      {activeDietPlan && (
        <PlanVsActualCard
          plan={activeDietPlan}
          todayMeals={todayMeals}
          completions={todayCompletions}
        />
      )}

      {/* 5. Collapsible Clinical Anthropometrics Details (keeps home decluttered) */}
      {clinicalResult && (
        <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowClinicalDetails((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#1E293B]/60 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                Klinik Hesaplama Detayları
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                BKİ {clinicalResult.bmi} • BMH {Math.round(clinicalResult.bmr)} kcal
              </span>
            </div>
            {showClinicalDetails ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showClinicalDetails && (
            <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100 dark:border-[#27354E]">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="text-xs font-bold text-emerald-500 hover:underline cursor-pointer"
                >
                  Profili Düzenle →
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
                  <div className="text-[10px] text-slate-500">BKİ (BMI)</div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white">
                    {clinicalResult.bmi}
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-500">
                    {clinicalResult.bmi_category}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
                  <div className="text-[10px] text-slate-500">Mevcut BMH / TDEE</div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {Math.round(clinicalResult.bmr)} / {Math.round(clinicalResult.tdee)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {clinicalResult.is_obese ? 'Mifflin-St Jeor' : 'Harris-Benedict'}
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
                  <div className="text-[10px] text-slate-500">
                    {clinicalResult.is_obese ? 'Düzeltilmiş Kilo' : 'İdeal Kilo'}
                  </div>
                  <div className="text-base font-extrabold text-teal-600 dark:text-teal-400">
                    {clinicalResult.is_obese && clinicalResult.adjusted_weight_kg
                      ? `${clinicalResult.adjusted_weight_kg} kg`
                      : `${clinicalResult.ideal_weight_kg} kg`}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Hedef BKİ {clinicalResult.ideal_bmi_for_age} ({clinicalResult.ideal_bmi_age_range})
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
                  <div className="text-[10px] text-slate-500">Pratik BMH / TDEE</div>
                  <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                    {Math.round(clinicalResult.practical_bmr)} / {Math.round(clinicalResult.practical_tdee)}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {clinicalResult.practical_bmr_formula}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Plan Modal */}
      <NewPlanModal
        open={newPlanModalOpen}
        onClose={() => setNewPlanModalOpen(false)}
        defaultTargetKcal={clinicalResult?.target_calories ?? 2000}
        clinicalRisks={getClinicalRisks()}
        isGenerating={dietPlanStatus === 'generating'}
        onGenerate={handleGeneratePlan}
      />
    </div>
  );
};
