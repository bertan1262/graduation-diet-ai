import React, { useState } from 'react';
import { Calculator, CheckCircle2, Database, KeyRound, LogOut, RefreshCw, Save, Server } from 'lucide-react';
import { api } from '../api/client';
import type { ActivityLevel, CalculationBasis, DietaryGoal } from '../api/types';
import { useApp } from '../context/AppContext';

const ACTIVITY_OPTIONS: { factor: number; level: ActivityLevel; label: string }[] = [
  { factor: 1.2, level: 'sedentary', label: 'Hareketsiz (1.2)' },
  { factor: 1.375, level: 'light', label: 'Az Hareketli (1.375)' },
  { factor: 1.55, level: 'moderate', label: 'Orta Hareketli (1.55)' },
  { factor: 1.725, level: 'active', label: 'Çok Hareketli (1.725)' },
  { factor: 1.9, level: 'very_active', label: 'Aşırı Hareketli (1.9)' },
];

export const ProfileScreen: React.FC = () => {
  const {
    user,
    savedProfile,
    setAuthSession,
    logout,
    fullName,
    setFullName,
    profileInput,
    setProfileInput,
    clinicalResult,
    recalculateClinical,
    saveProfileToDb,
    recalculateExchanges,
    apiBaseUrl,
    updateApiBaseUrl,
    refreshHealth,
  } = useApp();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [calcBusy, setCalcBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState(apiBaseUrl);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    setBusy(true);
    try {
      if (authMode === 'register') {
        const res = await api.register({ username, email, password });
        setAuthSession(res.user);
        setAuthMessage(`Hesap oluşturuldu ve giriş yapıldı (@${res.user.username}).`);
      } else {
        const res = await api.login({ username_or_email: username || email, password });
        setAuthSession(res.user);
        setAuthMessage(`Hoş geldin @${res.user.username}!`);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Kimlik doğrulama hatası.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshToken = async () => {
    setAuthError(null);
    setAuthMessage(null);
    try {
      await api.refresh();
      setAuthMessage('JWT Access & Refresh token başarıyla yenilendi.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Token yenilenemedi.');
    }
  };

  const patchAndCalculate = async (patch: Partial<typeof profileInput>) => {
    const next = { ...profileInput, ...patch };
    setProfileInput(next);
    setCalcBusy(true);
    setSaveMessage(null);
    try {
      const res = await recalculateClinical(next);
      if (res) {
        await recalculateExchanges(undefined, res.target_calories);
      }
    } finally {
      setCalcBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    setSaveMessage(null);
    setCalcBusy(true);
    try {
      if (user) {
        const prof = await saveProfileToDb();
        if (prof) setSaveMessage(`PostgreSQL'e kaydedildi (Hedef: ${Math.round(prof.target_calories)} kcal).`);
      } else {
        const res = await recalculateClinical();
        if (res) setSaveMessage(`Misafir hesaplaması güncellendi (${Math.round(res.target_calories)} kcal).`);
      }
    } catch (err) {
      setSaveMessage(`⚠️ ${err instanceof Error ? err.message : 'Kaydedilemedi'}`);
    } finally {
      setCalcBusy(false);
    }
  };

  const riskItems: { key: keyof typeof profileInput; label: string; isDeficiency: boolean }[] = [
    { key: 'has_diabetes', label: 'Diyabet / İnsülin Direnci', isDeficiency: false },
    { key: 'has_cholesterol', label: 'Kolesterol / Hiperlipidemi', isDeficiency: false },
    { key: 'has_hypertension', label: 'Hipertansiyon', isDeficiency: false },
    { key: 'has_b12_deficiency', label: 'B12 Eksikliği', isDeficiency: true },
    { key: 'has_iron_deficiency', label: 'Demir Eksikliği', isDeficiency: true },
    { key: 'has_magnesium_deficiency', label: 'Magnezyum Eksikliği', isDeficiency: true },
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Auth & PostgreSQL Account Card */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-500" />
            <h3 className="text-sm font-extrabold">Hesap & JWT Oturumu (`/auth/*`)</h3>
          </div>
          {user && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => void handleRefreshToken()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-[11px] font-bold hover:text-emerald-500"
              >
                <RefreshCw className="w-3 h-3" /> Token Yenile
              </button>
              <button
                onClick={logout}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-500 text-[11px] font-bold"
              >
                <LogOut className="w-3 h-3" /> Çıkış
              </button>
            </div>
          )}
        </div>

        {user ? (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3 flex items-center justify-between flex-wrap gap-2 text-xs">
            <div>
              <div className="font-extrabold text-emerald-700 dark:text-emerald-300">
                @{user.username} ({user.email})
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                PostgreSQL Durumu: {user.is_onboarded ? '✓ Profil Kayıtlı' : 'Profil henüz kaydedilmedi'}
                {savedProfile && ` • Son kayıt: ${new Date(savedProfile.updated_at).toLocaleTimeString('tr-TR')}`}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
              <Database className="w-3 h-3" /> JWT Aktif
            </span>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-2.5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold ${
                  authMode === 'register'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-100 dark:bg-[#1E293B] text-slate-500'
                }`}
              >
                Kayıt Ol (`POST /auth/register`)
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold ${
                  authMode === 'login'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-100 dark:bg-[#1E293B] text-slate-500'
                }`}
              >
                Giriş Yap (`POST /auth/login`)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder={authMode === 'register' ? 'Kullanıcı adı' : 'Kullanıcı adı veya e-posta'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs"
              />
              {authMode === 'register' && (
                <input
                  type="email"
                  required
                  placeholder="E-posta"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs"
                />
              )}
              <input
                type="password"
                required
                minLength={8}
                placeholder="Şifre (min 8 karakter)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 disabled:opacity-50"
            >
              {busy ? 'İşleniyor...' : authMode === 'register' ? 'Hesap Oluştur ve Bağlan' : 'Giriş Yap'}
            </button>
          </form>
        )}

        {authMessage && <div className="text-xs font-semibold text-emerald-500">✓ {authMessage}</div>}
        {authError && <div className="text-xs font-semibold text-rose-500">⚠️ {authError}</div>}
      </div>

      {/* 2. Full diet_app Stage 1 Clinical Calculator */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-500" />
            <div>
              <h3 className="text-sm font-extrabold">Klinik Antropometri & Kalori Hesaplayıcı</h3>
              <p className="text-[11px] text-slate-500">
                `diet_app` Motoru: BKİ ≥ 30 Mifflin / Düzeltilmiş Kilo / Pratik BMH / 65+ İdeal BKİ / 35 ml/kg Su
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <label className="col-span-2 sm:col-span-2 space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Ad Soyad</span>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 font-semibold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Cinsiyet</span>
            <select
              value={profileInput.gender}
              onChange={(e) => void patchAndCalculate({ gender: e.target.value as 'male' | 'female' })}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2.5 py-2 font-semibold"
            >
              <option value="female">Kadın</option>
              <option value="male">Erkek</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Yaş</span>
            <input
              type="number"
              min={1}
              max={120}
              value={profileInput.age}
              onChange={(e) => void patchAndCalculate({ age: Number(e.target.value) || 1 })}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Hedef</span>
            <select
              value={profileInput.goal}
              onChange={(e) => void patchAndCalculate({ goal: e.target.value as DietaryGoal })}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-2 py-2 font-semibold"
            >
              <option value="weight_loss">Kilo Ver (-400)</option>
              <option value="maintenance">Koru (0)</option>
              <option value="muscle_gain">Kas Kazan (+300)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Kilo (kg)</span>
            <input
              type="number"
              step="0.5"
              min={20}
              value={profileInput.weight_kg}
              onChange={(e) => void patchAndCalculate({ weight_kg: Number(e.target.value) || 20 })}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Boy (cm)</span>
            <input
              type="number"
              min={100}
              value={profileInput.height_cm}
              onChange={(e) => void patchAndCalculate({ height_cm: Number(e.target.value) || 100 })}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 font-bold"
            />
          </label>
          <label className="col-span-2 sm:col-span-3 space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Aktivite Seviyesi (PAL)</span>
            <select
              value={profileInput.activity_factor ?? 1.55}
              onChange={(e) => {
                const factor = Number(e.target.value);
                const opt = ACTIVITY_OPTIONS.find((o) => o.factor === factor);
                void patchAndCalculate({
                  activity_factor: factor,
                  activity_level: opt?.level ?? 'moderate',
                });
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 font-semibold"
            >
              {ACTIVITY_OPTIONS.map((o) => (
                <option key={o.factor} value={o.factor}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* 6 Clinical Risk & Deficiency Checkboxes */}
        <div className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] p-3 space-y-2">
          <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
            Klinik Risk Faktörleri ve Mikrobesin Eksiklikleri (Uyarı & AI Prompt Motoru)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {riskItems.map((item) => {
              const checked = Boolean(profileInput[item.key]);
              return (
                <label
                  key={item.key}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                    checked
                      ? item.isDeficiency
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-[#27354E] bg-white dark:bg-[#151D2F]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void patchAndCalculate({ [item.key]: e.target.checked })}
                    className="rounded accent-emerald-500"
                  />
                  <span className="leading-tight">{item.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Dual Calorie Cards (diet_app Card 1 vs Card 2) */}
        {clinicalResult && (
          <div className="space-y-3">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              Kalori Hesaplama Yöntemi Seçin (BKİ: {clinicalResult.bmi} — {clinicalResult.bmi_category})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Card 1: Current Weight */}
              <button
                type="button"
                onClick={() => void patchAndCalculate({ calculation_basis: 'current' as CalculationBasis })}
                className={`text-left rounded-2xl p-3.5 border-2 transition space-y-1 ${
                  profileInput.calculation_basis === 'current'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">1. Mevcut Kiloya Göre</span>
                  {profileInput.calculation_basis === 'current' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                  <div>Kilo: <strong>{profileInput.weight_kg} kg</strong></div>
                  <div>BMH: <strong>{clinicalResult.bmr} kcal</strong></div>
                  <div className="text-sm font-extrabold text-blue-600 dark:text-blue-400">
                    TDEE: {clinicalResult.tdee} kcal
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Formül: {clinicalResult.is_obese ? 'Mifflin-St Jeor (BKİ ≥ 30)' : 'Revised Harris-Benedict'}
                  </div>
                </div>
              </button>

              {/* Card 2: Ideal or Adjusted Weight + Practical BMR */}
              <button
                type="button"
                onClick={() => void patchAndCalculate({ calculation_basis: 'adjusted' as CalculationBasis })}
                className={`text-left rounded-2xl p-3.5 border-2 transition space-y-1 ${
                  profileInput.calculation_basis === 'adjusted' || profileInput.calculation_basis === 'ideal'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">
                    {clinicalResult.is_obese
                      ? '2. Düzeltilmiş Kiloya Göre (BKİ ≥ 30)'
                      : '2. İdeal Kiloya Göre (Pratik BMH)'}
                  </span>
                  {(profileInput.calculation_basis === 'adjusted' || profileInput.calculation_basis === 'ideal') && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                  <div>
                    İdeal Kilo: <strong>{clinicalResult.ideal_weight_kg} kg</strong>{' '}
                    <span className="text-[10px] text-slate-400">
                      (BKİ {clinicalResult.ideal_bmi_for_age} • {clinicalResult.ideal_bmi_age_range})
                    </span>
                  </div>
                  {clinicalResult.is_obese && clinicalResult.adjusted_weight_kg !== null && (
                    <div className="text-emerald-600 dark:text-emerald-400 font-bold">
                      Düzeltilmiş Kilo: {clinicalResult.adjusted_weight_kg} kg
                    </div>
                  )}
                  <div>Pratik BMH: <strong>{clinicalResult.practical_bmr} kcal</strong></div>
                  <div className="text-sm font-extrabold text-teal-600 dark:text-teal-400">
                    Pratik TDEE: {clinicalResult.practical_tdee} kcal
                  </div>
                  <div className="text-[10px] text-slate-400">Formül: {clinicalResult.practical_bmr_formula}</div>
                </div>
              </button>
            </div>

            {/* Target Summary & Clinical Risk Notes */}
            <div className="rounded-2xl bg-gradient-to-r from-emerald-500/15 to-teal-500/10 border border-emerald-500/30 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Nihai Günlük Hedef</div>
                <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                  {Math.round(clinicalResult.target_calories)} kcal / gün
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Protein: <strong>{clinicalResult.recommended_protein_g}g</strong> • Karb:{' '}
                  <strong>{clinicalResult.recommended_carbs_g}g</strong> • Yağ:{' '}
                  <strong>{clinicalResult.recommended_fat_g}g</strong> • Su:{' '}
                  <strong>{(clinicalResult.recommended_water_ml / 1000).toFixed(1)} L</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                disabled={calcBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 disabled:opacity-50 transition shadow-sm"
              >
                <Save className="w-4 h-4" />
                {user ? "PostgreSQL'e Kaydet" : 'Hesaplamayı Onayla'}
              </button>
            </div>

            {clinicalResult.clinical_risk_notes.length > 0 && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3 space-y-1 text-[11px] text-amber-800 dark:text-amber-300">
                <div className="font-extrabold">📋 Aktif Klinik Rehber Notları:</div>
                {clinicalResult.clinical_risk_notes.map((n, i) => (
                  <div key={i}>• {n}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {saveMessage && <div className="text-xs font-bold text-emerald-500">{saveMessage}</div>}
      </div>

      {/* 3. Backend / Laptop LAN Endpoint Setting */}
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-extrabold">
          <Server className="w-4 h-4 text-slate-400" />
          Backend API Adresi (Aynı Sunucu / Laptop LAN)
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="/api/v1 veya http://192.168.1.141:8000/api/v1"
            className="flex-1 rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs font-mono"
          />
          <button
            onClick={() => {
              updateApiBaseUrl(urlInput);
              void refreshHealth();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-500 text-white text-xs font-bold"
          >
            Uygula
          </button>
        </div>
      </div>
    </div>
  );
};
