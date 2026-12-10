import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  PlusCircle,
  QrCode,
  Search,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { api } from '../api/client';
import type { BarcodeScanResponse, RecognitionResponse } from '../api/types';
import { useApp } from '../context/AppContext';

const SCAN_STEPS = [
  '1. Fotoğraf gönderiliyor…',
  '2. Yemek ve içerikler tanınıyor…',
  '3. Kalori ve makrolar hesaplanıyor…',
] as const;

async function compressImageToBase64(file: File, maxDim = 1024): Promise<{ dataUrl: string; cleanBase64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Geçersiz görsel dosyası.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas oluşturulamadı.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const cleanBase64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, cleanBase64 });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CameraScreen: React.FC = () => {
  const { addLoggedMeal, setActiveTab } = useApp();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'photo' | 'barcode'>('photo');
  const [mealType, setMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('lunch');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [scanStep, setScanStep] = useState<number>(0);
  const [result, setResult] = useState<RecognitionResponse | null>(null);
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [barcodeResult, setBarcodeResult] = useState<BarcodeScanResponse | null>(null);
  const [scanningCode, setScanningCode] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [loggedSuccess, setLoggedSuccess] = useState<boolean>(false);

  useEffect(() => {
    if (!analyzing) {
      setScanStep(0);
      return;
    }
    setScanStep(0);
    const t1 = window.setTimeout(() => setScanStep(1), 900);
    const t2 = window.setTimeout(() => setScanStep(2), 2600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [analyzing]);

  const handleScanCode = async (overrideCode?: string) => {
    const code = (overrideCode ?? barcodeInput).trim();
    if (!code) return;
    if (overrideCode) setBarcodeInput(overrideCode);
    setScanningCode(true);
    setError(null);
    setBarcodeResult(null);
    setLoggedSuccess(false);
    try {
      const res = await api.scanCode(code);
      setBarcodeResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Barkod/QR çözümlenemedi.');
    } finally {
      setScanningCode(false);
    }
  };

  const handleLogBarcode = () => {
    if (!barcodeResult) return;
    const d = barcodeResult.detection;
    addLoggedMeal({
      name: d.foodName,
      mealType,
      portionGrams: Math.round(d.portionGrams),
      calories: Math.round(d.nutrition.calories),
      proteinGrams: Math.round(d.nutrition.proteinGrams),
      carbsGrams: Math.round(d.nutrition.carbsGrams),
      fatGrams: Math.round(d.nutrition.fatGrams),
    });
    setLoggedSuccess(true);
  };

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setLoggedSuccess(false);
    try {
      const { dataUrl, cleanBase64 } = await compressImageToBase64(file);
      setPreviewUrl(dataUrl);
      setImageBase64(cleanBase64);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Görsel işlenemedi.');
    }
  };

  const handleAnalyze = async () => {
    if (!imageBase64) return;
    setAnalyzing(true);
    setError(null);
    setLoggedSuccess(false);
    try {
      const res = await api.analyzePhoto({ image_base64: imageBase64, meal_type: mealType });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analiz başarısız.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLogMeal = () => {
    if (!result) return;
    const combinedName =
      result.plateName?.trim() ||
      result.detectedFoods.map((f) => f.foodName).join(' & ') ||
      'AI Analiz Edilen Tabak';
    const totalGrams = Math.round(result.detectedFoods.reduce((acc, f) => acc + f.portionGrams, 0));
    addLoggedMeal({
      name: combinedName,
      mealType,
      portionGrams: totalGrams || 250,
      calories: Math.round(result.totalNutrition.calories),
      proteinGrams: Math.round(result.totalNutrition.proteinGrams),
      carbsGrams: Math.round(result.totalNutrition.carbsGrams),
      fatGrams: Math.round(result.totalNutrition.fatGrams),
      fiberGrams: Math.round((result.totalNutrition.fiberGrams ?? 0) * 10) / 10,
      items: result.detectedFoods.map((f) => ({
        food_name: f.foodName,
        portion_grams: f.portionGrams,
        confidence_score: f.confidenceScore,
        calories: f.nutrition.calories,
        protein_grams: f.nutrition.proteinGrams,
        carbs_grams: f.nutrition.carbsGrams,
        fat_grams: f.nutrition.fatGrams,
        fiber_grams: f.nutrition.fiberGrams ?? 0,
      })),
    });
    setLoggedSuccess(true);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Mode Switcher matching mobile CameraScreen (AI Photo vs Barcode/QR) */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E]">
        <button
          onClick={() => {
            setMode('photo');
            setError(null);
          }}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            mode === 'photo' ? 'bg-emerald-500 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          📸 AI Tabak Fotoğrafı
        </button>
        <button
          onClick={() => {
            setMode('barcode');
            setError(null);
          }}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            mode === 'barcode' ? 'bg-emerald-500 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          🏷️ Barkod & QR Tarayıcı
        </button>
      </div>

      {mode === 'barcode' ? (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-500" />
              <div>
                <h2 className="text-sm font-extrabold">Barkod & QR Besin Sorgulama</h2>
                <p className="text-[11px] text-slate-500">
                  `POST /api/v1/nutrition/scan-code` (EAN-13, UPC, GS1 QR URL ve JSON QR destekli)
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleScanCode();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Barkod (8690637012345), GS1 QR URL veya JSON QR yapıştırın"
                className="flex-1 rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-2 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={scanningCode || !barcodeInput.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {scanningCode ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Sorgula
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '🥛 Sütaş Protein (8690637012345)', code: '8690637012345' },
                { label: '🍫 Züber Bar (8690504123456)', code: '8690504123456' },
                { label: '🌾 Eti Lifalif (8690574001234)', code: '8690574001234' },
                { label: '🔗 GS1 QR URL Testi', code: 'https://id.gs1.org/01/08690526012345' },
              ].map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => void handleScanCode(t.code)}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#1E293B] text-[11px] font-semibold hover:bg-emerald-500 hover:text-white transition"
                >
                  {t.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-500 font-semibold">
                ⚠️ {error}
              </div>
            )}
          </div>

          {barcodeResult && (
            <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-emerald-500/35 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-emerald-500">
                    Kaynak: {barcodeResult.source} • Kod: {barcodeResult.resolved_code}
                  </div>
                  <h3 className="text-sm font-extrabold">{barcodeResult.detection.foodName}</h3>
                  <p className="text-xs text-slate-500">{barcodeResult.detection.portionGrams} g porsiyon</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-sm font-extrabold shrink-0">
                  {Math.round(barcodeResult.detection.nutrition.calories)} kcal
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-blue-500/10 p-2">
                  <div className="text-[10px] font-bold text-blue-500">Protein</div>
                  <div className="font-extrabold">{barcodeResult.detection.nutrition.proteinGrams}g</div>
                </div>
                <div className="rounded-xl bg-amber-500/10 p-2">
                  <div className="text-[10px] font-bold text-amber-500">Karb</div>
                  <div className="font-extrabold">{barcodeResult.detection.nutrition.carbsGrams}g</div>
                </div>
                <div className="rounded-xl bg-pink-500/10 p-2">
                  <div className="text-[10px] font-bold text-pink-500">Yağ</div>
                  <div className="font-extrabold">{barcodeResult.detection.nutrition.fatGrams}g</div>
                </div>
              </div>

              {barcodeResult.detection.allergens && barcodeResult.detection.allergens.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {barcodeResult.detection.allergens.map((a) => (
                    <span
                      key={a}
                      className="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[11px] font-bold"
                    >
                      ⚠️ Alerjen: {a}
                    </span>
                  ))}
                </div>
              )}

              {loggedSuccess ? (
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className="w-full py-2.5 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Günlüğe Eklendi — Özete Git →
                </button>
              ) : (
                <button
                  onClick={handleLogBarcode}
                  className="w-full py-2.5 rounded-2xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 flex items-center justify-center gap-1.5 transition"
                >
                  <PlusCircle className="w-4 h-4" /> Günlüğüme Ekle
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
      <>
      <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] p-4 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Akıllı Tabak Tarayıcı</h2>
            <p className="text-xs text-slate-500">
              `POST /api/v1/nutrition/analyze-photo` → Laptop AI CV Servisi
            </p>
          </div>
          <select
            value={mealType}
            onChange={(e) => setMealType(e.target.value as typeof mealType)}
            className="rounded-xl border border-slate-200 dark:border-[#27354E] bg-slate-50 dark:bg-[#1E293B] px-3 py-1.5 text-xs font-bold"
          >
            <option value="breakfast">🌅 Kahvaltı</option>
            <option value="lunch">☀️ Öğle Yemeği</option>
            <option value="dinner">🌙 Akşam Yemeği</option>
            <option value="snack">🥜 Ara Öğün</option>
          </select>
        </div>

        {/* Hidden native camera & gallery inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Kamera ile fotoğraf çek"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handleFileSelected(file);
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          aria-label="Galeriden fotoğraf seç"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handleFileSelected(file);
          }}
        />

        {/* Preview Frame */}
        <div className="relative rounded-2xl overflow-hidden border-2 border-dashed border-slate-300 dark:border-[#27354E] bg-slate-50 dark:bg-[#0B0F19] min-h-56 flex items-center justify-center">
          {previewUrl ? (
            <>
              <img
                src={previewUrl}
                alt="Seçilen tabak"
                className={`w-full max-h-80 object-cover transition duration-300 ${
                  analyzing ? 'scale-[1.01] brightness-75' : ''
                }`}
              />
              {analyzing && (
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center mb-2.5 animate-pulse">
                    <Sparkles className="w-6 h-6 text-emerald-300" />
                  </div>
                  <div className="px-3 py-1 rounded-full bg-slate-900/80 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold">
                    {SCAN_STEPS[scanStep]}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-center p-6 space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <Camera className="w-7 h-7" />
              </div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Yemek fotoğrafı çekin veya galeriden seçin
              </p>
              <p className="text-[11px] text-slate-400">
                iPhone Safari&apos;de &quot;Fotoğraf Çek&quot; doğrudan yerel kamerayı açar.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => cameraInputRef.current?.click()}
            disabled={analyzing}
            className="flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 disabled:opacity-60 transition shadow-sm"
          >
            <Camera className="w-4 h-4" /> Fotoğraf Çek
          </button>
          <button
            onClick={() => galleryInputRef.current?.click()}
            disabled={analyzing}
            className="flex items-center justify-center gap-2 py-3 rounded-2xl bg-slate-100 dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 text-xs font-extrabold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 transition"
          >
            <ImageIcon className="w-4 h-4" /> Galeriden Seç
          </button>
        </div>

        {imageBase64 && (
          <button
            onClick={() => void handleAnalyze()}
            disabled={analyzing}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-extrabold shadow-md hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2 transition"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Tabağınız AI ile Analiz Ediliyor...
              </>
            ) : (
              '✨ Tabağı Analiz Et'
            )}
          </button>
        )}

        {/* 3-Step Animated Live Scan Progress */}
        {analyzing && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl bg-emerald-500/[0.06] dark:bg-[#101828] border border-emerald-500/30 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between text-[11px] font-extrabold">
              <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                Canlı Tabak Analizi
              </span>
              <span className="text-slate-500 dark:text-slate-400">Adım {scanStep + 1} / 3</span>
            </div>

            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1E293B] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700 ease-out"
                style={{ width: `${Math.round(((scanStep + 1) / SCAN_STEPS.length) * 100)}%` }}
              />
            </div>

            <div className="space-y-1.5">
              {SCAN_STEPS.map((label, idx) => {
                const isDone = idx < scanStep;
                const isCurrent = idx === scanStep;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-all ${
                      isCurrent
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold border border-emerald-500/30'
                        : isDone
                        ? 'text-emerald-600/80 dark:text-emerald-400/80 font-semibold'
                        : 'text-slate-400 dark:text-slate-500 font-medium'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : isCurrent ? (
                      <Loader2 className="w-4 h-4 text-emerald-500 animate-spin shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600 shrink-0" />
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-500 font-semibold">
            ⚠️ {error}
          </div>
        )}
      </div>

      {/* Recognition Result */}
      {result && (() => {
        const plateTitle =
          result.plateName?.trim() ||
          (result.detectedFoods.length === 1
            ? result.detectedFoods[0].foodName
            : result.detectedFoods.map((f) => f.foodName).join(' & ') || 'AI Analiz Edilen Tabak');
        const totalGrams = Math.round(
          result.detectedFoods.reduce((acc, f) => acc + (f.portionGrams || 0), 0)
        );
        const dishesWithIngredients = result.detectedFoods.filter(
          (f) => Array.isArray(f.ingredients) && f.ingredients.length > 0
        );
        const totalIngredientsCount = dishesWithIngredients.reduce(
          (acc, f) => acc + (f.ingredients?.length ?? 0),
          0
        );

        return (
          <div className="rounded-3xl bg-white dark:bg-[#151D2F] border border-emerald-500/35 p-4 space-y-4 shadow-xs">
            {/* Prominent Plate Title Card Header */}
            <div className="rounded-2xl bg-gradient-to-r from-emerald-500/12 via-teal-500/8 to-transparent border border-emerald-500/25 p-3.5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Utensils className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    Tabak Başlığı
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                    {plateTitle}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {result.detectedFoods.length} yemek tespit edildi
                    {totalGrams > 0 ? ` • Toplam ~${totalGrams} g` : ''}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-sm font-extrabold shrink-0">
                {Math.round(result.totalNutrition.calories)} kcal
              </span>
            </div>

            {/* Macro Summary Grid */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-blue-500/10 p-2">
                <div className="text-[10px] font-bold text-blue-500">Protein</div>
                <div className="font-extrabold">{result.totalNutrition.proteinGrams}g</div>
              </div>
              <div className="rounded-xl bg-amber-500/10 p-2">
                <div className="text-[10px] font-bold text-amber-500">Karb</div>
                <div className="font-extrabold">{result.totalNutrition.carbsGrams}g</div>
              </div>
              <div className="rounded-xl bg-pink-500/10 p-2">
                <div className="text-[10px] font-bold text-pink-500">Yağ</div>
                <div className="font-extrabold">{result.totalNutrition.fatGrams}g</div>
              </div>
            </div>

            {/* Detected Dishes Section (cleanly separated from ingredients) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  🍽️ Tespit Edilen Yemekler
                </h4>
                <span className="text-[10px] font-semibold text-slate-400">
                  {result.detectedFoods.length} öğe
                </span>
              </div>

              {result.detectedFoods.map((food) => (
                <div
                  key={food.id}
                  className="rounded-2xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200/70 dark:border-[#27354E] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {food.foodName}
                    </span>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {Math.round(food.portionGrams)} g • {Math.round(food.nutrition.calories)} kcal
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      P: {food.nutrition.proteinGrams}g • KH: {food.nutrition.carbsGrams}g • Y:{' '}
                      {food.nutrition.fatGrams}g
                    </span>
                    <span className="font-bold text-slate-600 dark:text-slate-300">
                      Güven: %{Math.round(food.confidenceScore * 100)}
                    </span>
                  </div>
                  {food.allergens && food.allergens.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {food.allergens.map((a) => (
                        <span
                          key={a}
                          className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[10px] font-bold"
                        >
                          ⚠️ Alerjen: {a}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Dedicated Estimated Ingredients & Grams Box */}
            {dishesWithIngredients.length > 0 && (
              <div className="rounded-2xl bg-emerald-500/[0.06] dark:bg-emerald-500/10 border border-emerald-500/25 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                    📋 Tahmini İçerikler &amp; Gramajlar
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    {totalIngredientsCount} bileşen
                  </span>
                </div>

                <div className="space-y-2.5">
                  {dishesWithIngredients.map((dish) => (
                    <div key={`ing-${dish.id}`} className="space-y-1.5">
                      {dishesWithIngredients.length > 1 && (
                        <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 px-0.5">
                          {dish.foodName}
                        </div>
                      )}
                      <div className="space-y-1.5">
                        {(dish.ingredients ?? []).map((ing, idx) => (
                          <div
                            key={`${dish.id}-ing-${idx}-${ing.name}`}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/85 dark:bg-[#151D2F]/90 border border-emerald-500/15 px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2 min-w-0 font-semibold text-slate-800 dark:text-slate-100">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span className="truncate">{ing.name}</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                                {Math.round(ing.grams)}g
                              </span>
                              {typeof ing.calories === 'number' && !Number.isNaN(ing.calories) && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                                  {Math.round(ing.calories)} kcal
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-100 dark:bg-[#1E293B] p-2.5 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{result.disclaimer}</span>
            </div>

            {loggedSuccess ? (
              <button
                onClick={() => setActiveTab('dashboard')}
                className="w-full py-2.5 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> Günlüğe Eklendi — Özete Git →
              </button>
            ) : (
              <button
                onClick={handleLogMeal}
                className="w-full py-2.5 rounded-2xl bg-emerald-500 text-white text-xs font-extrabold hover:bg-emerald-600 flex items-center justify-center gap-1.5 transition"
              >
                <PlusCircle className="w-4 h-4" /> Günlüğüme Ekle
              </button>
            )}
          </div>
        );
      })()}
      </>
      )}
    </div>
  );
};
