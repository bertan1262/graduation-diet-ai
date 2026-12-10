import React, { useState } from 'react';
import { Droplets, Flame, Plus, RefreshCw, Server, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DonutChart } from '../components/DonutChart';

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
    setActiveTab,
    user,
    fullName,
  } = useApp();

  const [quickMealName, setQuickMealName] = useState('');
  const [quickMealKcal, setQuickMealKcal] = useState('350');
  const [quickMealType, setQuickMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('snack');

  const ctx = buildDietContext();
  const waterGoal = clinicalResult?.recommended_water_ml ?? 2500;
  const waterPct = Math.min(100, Math.round((waterIntakeMl / waterGoal) * 100));

  const consumedPct = Math.min(100, Math.round((ctx.consumedCalories / Math.max(1, ctx.targetCalories)) * 100));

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

  return (
    <div className="space-y-4 pb-6">
      {/* Live Backend & Local AI Status Strip */}
      <div className="rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs">
          <Server className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                health
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${health ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              Backend: {health ? 'Çevrimiçi' : 'Kapalı'}
            </span>
            {health && (
              <>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300">
                  Sohbet DB: {health.chat_store}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    health.ai_service_reachable
                      ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  Yerel AI: {health.ai_service_reachable ? 'Bağlı' : 'Yedek Mod'}
                </span>
              </>
            )}
          </div>
        </div>
        <button
          onClick={() => void refreshHealth()}
          className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 hover:text-emerald-500 transition"
          title="Bağlantıyı yenile"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      {healthError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
          ⚠️ {healthError}
        </div>
      )}

      {/* Hero Greeting + Calorie Ring Card */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Hoş geldin, {user ? `@${user.username}` : fullName}
            </p>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
              Günlük Kalori Özeti
            </h2>
          </div>
          <button
            onClick={() => setActiveTab('camera')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-xs font-bold shadow-sm hover:bg-emerald-600 transition"
          >
            📸 Tabak Tara
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-5">
          <DonutChart
            size={136}
            strokeWidth={14}
            slices={[
              { label: 'Alınan', value: ctx.consumedCalories, color: '#10B981' },
              { label: 'Kalan', value: ctx.remainingCalories, color: '#33415533' },
            ]}
            centerTop={`${ctx.remainingCalories}`}
            centerBottom="kcal kaldı"
          />

          <div className="flex-1 w-full space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-2.5">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">HEDEF</div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white">{ctx.targetCalories}</div>
              </div>
              <div className="rounded-2xl bg-amber-500/10 p-2.5">
                <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">ALINAN</div>
                <div className="text-sm font-extrabold text-amber-600 dark:text-amber-400">{ctx.consumedCalories}</div>
              </div>
              <div className="rounded-2xl bg-emerald-500/10 p-2.5">
                <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">İLERLEME</div>
                <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">%{consumedPct}</div>
              </div>
            </div>

            {/* Macro Progress Bars matching Mobile Colors */}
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
      </div>

      {/* Clinical Anthropometrics Snapshot (diet_app engine) */}
      {clinicalResult && (
        <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Klinik Hesaplama Özeti (diet_app)
              </h3>
            </div>
            <button
              onClick={() => setActiveTab('profile')}
              className="text-xs font-bold text-emerald-500 hover:underline"
            >
              Düzenle →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3">
              <div className="text-[10px] text-slate-500">BKİ (BMI)</div>
              <div className="text-base font-extrabold text-slate-900 dark:text-white">{clinicalResult.bmi}</div>
              <div className="text-[10px] font-semibold text-emerald-500">{clinicalResult.bmi_category}</div>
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
              <div className="text-[10px] text-slate-400 truncate">{clinicalResult.practical_bmr_formula}</div>
            </div>
          </div>
        </div>
      )}

      {/* Hydration Tracker (weight × 35 ml) */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 flex items-center justify-center text-cyan-500">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Su Takibi</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klinik hedef (35 ml/kg): {(waterGoal / 1000).toFixed(1)} L ({waterGoal} ml)
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-base font-extrabold text-cyan-500">{waterIntakeMl} ml</div>
            <div className="text-[10px] text-slate-400">%{waterPct}</div>
          </div>
        </div>

        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-[#1E293B] overflow-hidden">
          <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${waterPct}%` }} />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => addWater(250)}
            className="flex-1 py-2 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-xs font-bold hover:bg-cyan-500 hover:text-white transition"
          >
            +250 ml (1 Bardak)
          </button>
          <button
            onClick={() => addWater(500)}
            className="flex-1 py-2 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-xs font-bold hover:bg-cyan-500 hover:text-white transition"
          >
            +500 ml (Şişe)
          </button>
          <button
            onClick={resetWater}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-500 text-xs font-semibold hover:text-rose-500 transition"
          >
            Sıfırla
          </button>
        </div>
      </div>

      {/* Today's Meals Diary */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Bugünkü Öğünler</h3>
          <button
            onClick={() => setActiveTab('chat')}
            className="inline-flex items-center gap-1 text-xs font-bold text-purple-500 hover:underline"
          >
            <Sparkles className="w-3.5 h-3.5" /> AI&apos;ya Sor
          </button>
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
            className="col-span-2 rounded-xl bg-emerald-500 text-white font-bold flex items-center justify-center hover:bg-emerald-600 transition"
            title="Ekle"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <div className="space-y-2">
          {todayMeals.map((meal) => (
            <div
              key={meal.id}
              className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-[#1E293B] px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{meal.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {meal.loggedAt} • P:{meal.proteinGrams}g • KH:{meal.carbsGrams}g • Y:{meal.fatGrams}g
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-extrabold text-amber-500">{meal.calories} kcal</span>
                <button
                  type="button"
                  onClick={() => removeLoggedMeal(meal.id)}
                  aria-label={`${meal.name} öğününü sil`}
                  className="p-2 text-slate-400 hover:text-rose-500 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
