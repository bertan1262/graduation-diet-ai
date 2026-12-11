import {
  RecognitionResponse,
  ChatMessage,
  UserDietContext,
  MealPlanDay,
  BMRCalculationRequest,
  BMRCalculationResponse,
  SuggestedMealAction,
  BackendUser,
  AuthTokenResponse,
  BackendProfile,
  ProfileUpdatePayload,
  BackendFoodSearchItem,
  ChatHistoryResponse,
  LoggedMealItem,
  MealType,
  UserProfile,
  ActivityLevel,
  DietaryGoal,
  CalculationBasis,
  IngredientEstimate,
  DietPlan,
  DietPlanExchange,
  DietPlanSlot,
  DietPlanSlotId,
  PlanIntensity,
  PlanProteinLevel,
  PlanSwapAction,
  SystemHealthStatus,
} from '../types';
import { useDietStore } from '../store/useDietStore';
import { secureStorage } from './secureStorage';
import {
  DIET_PLAN_SLOTS_META,
  generateDietPlanOffline,
  normalizePlanGoal,
  PlanGoalInput,
  regenerateSlotOffline,
} from '../utils/dietPlanEngine';

const DEFAULT_DEV_API_URL = 'http://localhost:8000/api/v1';
const DEFAULT_PROD_API_URL = 'https://api.dietai.app/api/v1';

function isPrivateLanHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '10.0.2.2' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

function extractHostname(url: string): string {
  const match = url.match(/^https?:\/\/(?:\[([^\]]+)\]|([^/:?#]+))/i);
  return (match?.[1] || match?.[2] || '').toLowerCase();
}

/**
 * Normalizes a user-supplied or env API URL into a consistent `.../api/v1` base URL.
 * Bare host/IP inputs like `http://192.168.1.50:8000` or `192.168.1.50:8000` become
 * `http://192.168.1.50:8000/api/v1`.
 */
export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let withScheme = trimmed;
  if (!/^https?:\/\//i.test(withScheme)) {
    const candidateHost = withScheme.split(/[/:?#]/)[0] || '';
    const scheme = isPrivateLanHost(candidateHost) ? 'http://' : 'https://';
    withScheme = `${scheme}${withScheme}`;
  }

  const stripped = withScheme.replace(/\/+$/, '');
  if (/\/api\/v1$/i.test(stripped)) {
    return stripped;
  }
  if (/\/api$/i.test(stripped)) {
    return `${stripped}/v1`;
  }
  if (/^https?:\/\/[^/]+$/i.test(stripped)) {
    return `${stripped}/api/v1`;
  }
  return stripped;
}

/**
 * Resolves the API Base URL. Checks persisted `customApiBaseUrl` first, then env vars.
 * Permits `http://` private LAN hosts (`localhost`, `127.0.0.1`, `10.*`, `192.168.*`,
 * `172.16-31.*`, `*.local`) even in release builds (`!__DEV__`), while enforcing HTTPS
 * for public hosts.
 */
export const resolveApiBaseUrl = (): string => {
  const isDevEnv = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

  let customUrl = '';
  try {
    const storeCustomUrl = useDietStore.getState().customApiBaseUrl;
    if (typeof storeCustomUrl === 'string' && storeCustomUrl.trim()) {
      customUrl = storeCustomUrl.trim();
    }
  } catch {
    // Store may not be initialized yet
  }

  const rawEnvUrl = (
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    ''
  ).trim();

  const rawCandidate = customUrl || rawEnvUrl;
  if (!rawCandidate) {
    return isDevEnv ? DEFAULT_DEV_API_URL : DEFAULT_PROD_API_URL;
  }

  const normalizedUrl = normalizeApiBaseUrl(rawCandidate);
  if (!normalizedUrl) {
    return isDevEnv ? DEFAULT_DEV_API_URL : DEFAULT_PROD_API_URL;
  }

  if (!isDevEnv && normalizedUrl.startsWith('http://')) {
    const hostname = extractHostname(normalizedUrl);
    if (!isPrivateLanHost(hostname)) {
      console.warn(
        '[Security] Insecure HTTP public API URL detected in production build. Enforcing secure production URL.'
      );
      return DEFAULT_PROD_API_URL;
    }
  }

  return normalizedUrl;
};

/**
 * Builds request headers and automatically attaches `Authorization: Bearer <token>`
 * from hardware-backed `expo-secure-store` when a session token is present.
 */
async function buildRequestHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const token = await secureStorage.getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

const isMockEnabled = (): boolean => {
  try {
    const storeMock = useDietStore.getState().useMockData;
    if (typeof storeMock === 'boolean') {
      return storeMock;
    }
  } catch {
    // If invoked before Zustand hydration
  }
  return process.env.EXPO_PUBLIC_USE_MOCK_DATA === 'true';
};

const MEDICAL_GUARDRAIL_KEYWORDS = [
  'ilaç',
  'tedavi',
  'hastalık',
  'ağrı',
  'reçete',
  'tansiyon',
  'diyabet',
  'teşhis',
  'antibiyotik',
  'kanser',
  'guatr',
];

export function isMedicalQuery(text: string): boolean {
  const normalized = text
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i');

  return MEDICAL_GUARDRAIL_KEYWORDS.some((kw) => {
    const normalizedKw = kw
      .toLocaleLowerCase('tr-TR')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i');
    return normalized.includes(normalizedKw);
  });
}

// Network timeout helper
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

let refreshPromise: Promise<boolean> | null = null;
let activeChatSessionId: string | null = null;
let activeChatXhr: XMLHttpRequest | null = null;

function bumpStoreAuthRevision(): void {
  try {
    useDietStore.getState().bumpAuthRevision();
  } catch {
    // Store may not be ready yet
  }
}

export function abortActiveChatStream(): void {
  if (activeChatXhr) {
    const xhr = activeChatXhr;
    activeChatXhr = null;
    try {
      xhr.abort();
    } catch {
      // Ignore abort errors
    }
  }
}

function mapRawErrorToTurkish(rawDetail: string | null, status: number, fallback: string): string {
  const clean = (rawDetail || '').trim();
  const upper = clean.toUpperCase();
  if (upper.includes('NO_MODEL_LOADED')) {
    return 'Yerel AI sunucusunda (LM Studio / Ollama) yüklü model bulunamadı. Lütfen bir model yükleyip tekrar deneyin.';
  }
  if (status === 401) {
    return clean || 'Oturum süresi doldu. Lütfen Profil sekmesinden tekrar giriş yapın.';
  }
  if (clean) {
    return clean;
  }
  if (status === 503) {
    return 'AI servisine şu anda ulaşılamıyor. Sunucu ve yerel model durumunu kontrol edin.';
  }
  if (status === 504) {
    return 'AI servisi zaman aşımına uğradı. Model yanıtı beklenenden uzun sürdü, lütfen tekrar deneyin.';
  }
  return fallback;
}

function parseErrorDetailFromText(rawText: string, status: number, fallback: string): string {
  let detail: string | null = null;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed?.detail === 'string') {
        detail = parsed.detail;
      } else if (Array.isArray(parsed?.detail)) {
        detail = parsed.detail
          .map((item: any) => (typeof item === 'string' ? item : item?.msg))
          .filter(Boolean)
          .join(', ');
      } else if (typeof parsed?.error === 'string') {
        detail = parsed.error;
      } else if (typeof parsed?.message === 'string') {
        detail = parsed.message;
      }
    } catch {
      const trimmed = rawText.trim();
      if (trimmed && trimmed.length <= 280 && !trimmed.startsWith('<')) {
        detail = trimmed;
      }
    }
  }
  return mapRawErrorToTurkish(detail, status, fallback);
}

async function parseErrorDetailFromResponse(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    return parseErrorDetailFromText(text, res.status, fallback);
  } catch {
    return mapRawErrorToTurkish(null, res.status, fallback);
  }
}

/**
 * Rotates the access token using the hardware-stored refresh token.
 * Deduplicates concurrent callers synchronously before any await.
 */
function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const refreshToken = await secureStorage.getRefreshToken();
      if (!refreshToken) {
        await secureStorage.clearAuthToken();
        bumpStoreAuthRevision();
        return false;
      }
      const baseUrl = resolveApiBaseUrl();
      const res = await fetchWithTimeout(
        `${baseUrl}/auth/refresh`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        },
        6000
      );
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.access_token === 'string') {
          await secureStorage.setAuthToken(data.access_token);
          if (data.refresh_token) {
            await secureStorage.setRefreshToken(data.refresh_token);
          }
          bumpStoreAuthRevision();
          return true;
        }
      }
      await secureStorage.clearAuthToken();
      bumpStoreAuthRevision();
      return false;
    } catch {
      await secureStorage.clearAuthToken();
      bumpStoreAuthRevision();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

/**
 * Bearer-authenticated request that retries once with a fresh token on 401.
 */
async function authorizedFetch(
  url: string,
  options: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const firstHeaders = await buildRequestHeaders();
  const first = await fetchWithTimeout(url, { ...options, headers: firstHeaders }, timeoutMs);
  if (first.status !== 401) return first;

  const refreshed = await tryRefreshSession();
  if (!refreshed) return first;

  const retryHeaders = await buildRequestHeaders();
  return fetchWithTimeout(url, { ...options, headers: retryHeaders }, timeoutMs);
}

// Mock data to enable instant parallel mobile UI development & offline reliability
const MOCK_RECOGNITION: RecognitionResponse = {
  timestamp: new Date().toISOString(),
  plateName: 'Izgara Tavuk & Kinoa Tabağı',
  detectedFoods: [
    {
      id: 'f-1',
      foodName: 'Izgara Tavuk Göğsü',
      portionGrams: 180,
      confidenceScore: 0.94,
      nutrition: {
        calories: 297,
        proteinGrams: 55.8,
        carbsGrams: 0.0,
        fatGrams: 6.5,
        fiberGrams: 0.0,
      },
      ingredients: [
        { name: 'Tavuk göğsü', grams: 165, calories: 272 },
        { name: 'Zeytinyağı & baharat marine', grams: 15, calories: 25 },
      ],
    },
    {
      id: 'f-2',
      foodName: 'Kinoa & Akdeniz Salatası',
      portionGrams: 150,
      confidenceScore: 0.88,
      nutrition: {
        calories: 185,
        proteinGrams: 5.2,
        carbsGrams: 28.4,
        fatGrams: 6.1,
        fiberGrams: 4.8,
      },
      ingredients: [
        { name: 'Haşlanmış kinoa', grams: 80, calories: 96 },
        { name: 'Akdeniz yeşilliği & roka', grams: 35, calories: 10 },
        { name: 'Çeri domates & salatalık', grams: 25, calories: 8 },
        { name: 'Zeytinyağlı nar ekşili sos', grams: 10, calories: 71 },
      ],
    },
  ],
  totalNutrition: {
    calories: 482,
    proteinGrams: 61.0,
    carbsGrams: 28.4,
    fatGrams: 12.6,
    fiberGrams: 4.8,
  },
  disclaimer:
    'Porsiyon ve kalori tahminleri yapay zekâ modelince yapılmıştır; tıbbi tanı veya reçete yerine geçmez.',
};

function formatDisplayTime(rawTimestamp?: string): string {
  if (!rawTimestamp) {
    return new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(
      new Date()
    );
  }
  if (/^\d{2}:\d{2}$/.test(rawTimestamp)) {
    return rawTimestamp;
  }
  const parsed = new Date(rawTimestamp);
  if (!isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(parsed);
  }
  return rawTimestamp;
}

function normalizeMealType(raw?: string): MealType {
  if (raw === 'breakfast' || raw === 'lunch' || raw === 'dinner' || raw === 'snack') {
    return raw;
  }
  return 'lunch';
}

function normalizeIngredients(raw: unknown): IngredientEstimate[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: IngredientEstimate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const grams = Number(rec.grams ?? rec.estimated_grams ?? 0);
    if (!name || !Number.isFinite(grams) || grams <= 0) continue;
    const rawCal = rec.calories ?? rec.kcal;
    const calories =
      rawCal !== undefined && rawCal !== null && Number.isFinite(Number(rawCal))
        ? Math.round(Number(rawCal))
        : undefined;
    parsed.push({ name, grams: Math.round(grams), calories });
  }
  return parsed.length > 0 ? parsed : null;
}

function normalizeSuggestedMeal(raw: unknown): SuggestedMealAction | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!name) return undefined;
  const portionGrams = Number(rec.portionGrams ?? rec.portion_grams ?? 150);
  const calories = Number(rec.calories ?? 0);
  const proteinGrams = Number(rec.proteinGrams ?? rec.protein_grams ?? rec.protein ?? 0);
  const carbsGrams = Number(rec.carbsGrams ?? rec.carbs_grams ?? rec.carbs ?? 0);
  const fatGrams = Number(rec.fatGrams ?? rec.fat_grams ?? rec.fat ?? 0);
  const rawFiber = rec.fiberGrams ?? rec.fiber_grams ?? rec.fiber;
  const fiberGrams =
    rawFiber !== undefined && rawFiber !== null && Number.isFinite(Number(rawFiber))
      ? Number(rawFiber)
      : undefined;

  return {
    name,
    portionGrams: Number.isFinite(portionGrams) && portionGrams > 0 ? portionGrams : 150,
    mealType: normalizeMealType(typeof rec.mealType === 'string' ? rec.mealType : String(rec.meal_type ?? 'snack')),
    calories: Number.isFinite(calories) ? Math.round(calories) : 0,
    proteinGrams: Number.isFinite(proteinGrams) ? Math.round(proteinGrams * 10) / 10 : 0,
    carbsGrams: Number.isFinite(carbsGrams) ? Math.round(carbsGrams * 10) / 10 : 0,
    fatGrams: Number.isFinite(fatGrams) ? Math.round(fatGrams * 10) / 10 : 0,
    fiberGrams,
  };
}

const VALID_SLOT_IDS: readonly DietPlanSlotId[] = [
  'breakfast',
  'snack1',
  'lunch',
  'snack2',
  'dinner',
  'snack3',
];

function isValidDietPlanSlotId(value: unknown): value is DietPlanSlotId {
  return typeof value === 'string' && VALID_SLOT_IDS.includes(value as DietPlanSlotId);
}

function normalizePlanSwap(raw: unknown): PlanSwapAction | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const rawSlotId = rec.slotId ?? rec.slot_id;
  if (!isValidDietPlanSlotId(rawSlotId)) return undefined;
  const rawInstructions = Array.isArray(rec.instructions) ? rec.instructions : [];
  const instructions = rawInstructions
    .map((line) => String(line ?? '').trim())
    .filter((line) => line.length > 0);
  if (instructions.length === 0) return undefined;
  const reason =
    typeof rec.reason === 'string' && rec.reason.trim().length > 0
      ? rec.reason.trim()
      : undefined;
  return {
    slotId: rawSlotId,
    instructions,
    ...(reason ? { reason } : {}),
  };
}

function mapBackendExchangeToClient(raw: any): DietPlanExchange {
  return {
    foodId: String(raw?.food_id ?? raw?.foodId ?? ''),
    label: String(raw?.label ?? raw?.food_id ?? raw?.foodId ?? 'Besin'),
    portions: Number(raw?.portions ?? 0) || 0,
  };
}

function mapBackendSlotToClient(raw: any, fallbackIndex = 0): DietPlanSlot {
  const fallbackMeta = DIET_PLAN_SLOTS_META[fallbackIndex] ?? DIET_PLAN_SLOTS_META[0];
  const rawSlotId = raw?.slot_id ?? raw?.slotId;
  const slotId: DietPlanSlotId = isValidDietPlanSlotId(rawSlotId)
    ? rawSlotId
    : fallbackMeta.slotId;
  const meta = DIET_PLAN_SLOTS_META.find((m) => m.slotId === slotId) ?? fallbackMeta;

  const rawExchanges = Array.isArray(raw?.exchanges) ? raw.exchanges : [];
  const rawInstructions = Array.isArray(raw?.instructions) ? raw.instructions : [];

  return {
    slotId,
    label: typeof raw?.label === 'string' && raw.label.trim() ? raw.label.trim() : meta.label,
    time: typeof raw?.time === 'string' && raw.time.trim() ? raw.time.trim() : meta.time,
    targetKcal: Math.round(Number(raw?.target_kcal ?? raw?.targetKcal ?? 0) || 0),
    proteinG: Math.round((Number(raw?.protein_g ?? raw?.proteinG ?? 0) || 0) * 10) / 10,
    carbsG: Math.round((Number(raw?.carbs_g ?? raw?.carbsG ?? 0) || 0) * 10) / 10,
    fatG: Math.round((Number(raw?.fat_g ?? raw?.fatG ?? 0) || 0) * 10) / 10,
    exchanges: rawExchanges.map(mapBackendExchangeToClient),
    instructions: rawInstructions
      .map((line: unknown) => String(line ?? '').trim())
      .filter((line: string) => line.length > 0),
  };
}

function normalizePlanIntensity(value: unknown): PlanIntensity | undefined {
  if (value === 'light' || value === 'moderate' || value === 'aggressive') {
    return value;
  }
  return undefined;
}

function normalizePlanProteinLevel(value: unknown): PlanProteinLevel | undefined {
  if (value === 'standard' || value === 'high' || value === 'extra_high') {
    return value;
  }
  return undefined;
}

function mapBackendDietPlanToClient(raw: any): DietPlan {
  const rawSlots = Array.isArray(raw?.slots) ? raw.slots : [];
  const mappedSlots = rawSlots.map((slot: any, idx: number) => mapBackendSlotToClient(slot, idx));
  const intensity = normalizePlanIntensity(raw?.intensity);
  const proteinLevel = normalizePlanProteinLevel(raw?.protein_level ?? raw?.proteinLevel);

  return {
    id: String(raw?.id ?? `plan-${Date.now()}`),
    createdAt: String(raw?.created_at ?? raw?.createdAt ?? new Date().toISOString()),
    title: String(raw?.title ?? 'Günlük Klinik Diyet Planı'),
    targetKcal: Math.round(Number(raw?.target_kcal ?? raw?.targetKcal ?? 2000) || 2000),
    presetKcal: Math.round(Number(raw?.preset_kcal ?? raw?.presetKcal ?? raw?.target_kcal ?? 2000) || 2000),
    summary: String(raw?.summary ?? ''),
    tips: Array.isArray(raw?.tips)
      ? raw.tips.map((t: unknown) => String(t ?? '').trim()).filter(Boolean)
      : [],
    styleNote: raw?.style_note ?? raw?.styleNote ?? null,
    ...(intensity ? { intensity } : {}),
    ...(proteinLevel ? { proteinLevel } : {}),
    slots: mappedSlots,
    aiAvailable: Boolean(raw?.ai_available ?? raw?.aiAvailable ?? false),
    model: String(raw?.model ?? 'unknown'),
  };
}

function mapClientDietPlanToBackend(plan: DietPlan) {
  return {
    id: plan.id,
    created_at: plan.createdAt,
    title: plan.title,
    target_kcal: plan.targetKcal,
    preset_kcal: plan.presetKcal,
    summary: plan.summary,
    tips: plan.tips,
    style_note: plan.styleNote ?? null,
    ...(plan.intensity ? { intensity: plan.intensity } : {}),
    ...(plan.proteinLevel ? { protein_level: plan.proteinLevel } : {}),
    slots: plan.slots.map((slot) => ({
      slot_id: slot.slotId,
      label: slot.label,
      time: slot.time,
      target_kcal: slot.targetKcal,
      protein_g: slot.proteinG,
      carbs_g: slot.carbsG,
      fat_g: slot.fatG,
      exchanges: slot.exchanges.map((ex) => ({
        food_id: ex.foodId,
        label: ex.label,
        portions: ex.portions,
      })),
      instructions: slot.instructions,
    })),
    ai_available: plan.aiAvailable,
    model: plan.model,
  };
}

export function mapBackendProfileToUserProfile(
  profile: BackendProfile,
  fallbackName?: string
): Partial<UserProfile> {
  const validActivities: ActivityLevel[] = [
    'sedentary',
    'light',
    'moderate',
    'active',
    'very_active',
  ];
  const validGoals: DietaryGoal[] = ['weight_loss', 'muscle_gain', 'maintenance'];
  const validBasis: CalculationBasis[] = ['current', 'ideal', 'adjusted'];

  const activityLevel: ActivityLevel = validActivities.includes(
    profile.activity_level as ActivityLevel
  )
    ? (profile.activity_level as ActivityLevel)
    : 'moderate';
  const dietaryGoal: DietaryGoal = validGoals.includes(profile.goal as DietaryGoal)
    ? (profile.goal as DietaryGoal)
    : 'maintenance';
  const calculationBasis: CalculationBasis = validBasis.includes(
    profile.calculation_basis as CalculationBasis
  )
    ? (profile.calculation_basis as CalculationBasis)
    : 'current';

  return {
    name: profile.full_name?.trim() || fallbackName || 'Kullanıcı',
    gender: profile.gender === 'female' ? 'female' : 'male',
    age: profile.age,
    heightCm: profile.height_cm,
    weightKg: profile.weight_kg,
    activityLevel,
    dietaryGoal,
    doesSports: profile.does_sports,
    sportsDaysPerWeek: profile.sports_days_per_week,
    calculationBasis,
    hasDiabetes: profile.has_diabetes,
    hasCholesterol: profile.has_cholesterol,
    hasHypertension: profile.has_hypertension,
    hasB12Deficiency: Boolean(profile.has_b12_deficiency),
    hasIronDeficiency: Boolean(profile.has_iron_deficiency),
    hasMagnesiumDeficiency: Boolean(profile.has_magnesium_deficiency),
    bmi: profile.bmi,
    bmrFormulaUsed: profile.bmr_formula_used,
    bmr: Math.round(profile.bmr),
    tdee: Math.round(profile.tdee),
    idealWeightKg: profile.ideal_weight_kg,
    adjustedWeightKg: profile.adjusted_weight_kg ?? null,
    practicalBmr:
      profile.practical_bmr !== undefined && profile.practical_bmr !== null
        ? Math.round(profile.practical_bmr)
        : undefined,
    practicalTdee:
      profile.practical_tdee !== undefined && profile.practical_tdee !== null
        ? Math.round(profile.practical_tdee)
        : undefined,
    recommendedWaterMl: profile.recommended_water_ml,
    waterGoalMl: profile.recommended_water_ml || Math.round(profile.weight_kg * 35),
    targetCalories: Math.round(profile.target_calories),
    targetProteinGrams: Math.round(profile.recommended_protein_g),
    targetCarbsGrams: Math.round(profile.recommended_carbs_g),
    targetFatGrams: Math.round(profile.recommended_fat_g),
  };
}

export const apiService = {
  /**
   * Returns current effective API & security configuration
   */
  getConfig() {
    const baseUrl = resolveApiBaseUrl();
    return {
      baseUrl,
      isHttps: baseUrl.startsWith('https://'),
      isMock: isMockEnabled(),
      isSecureStoreActive: secureStorage.isHardwareEncrypted(),
    };
  },

  /**
   * Persist or clear JWT tokens in hardware-backed Expo SecureStore
   */
  async setSessionTokens(accessToken: string, refreshToken?: string): Promise<void> {
    await secureStorage.setAuthToken(accessToken);
    if (refreshToken) {
      await secureStorage.setRefreshToken(refreshToken);
    }
    bumpStoreAuthRevision();
  },

  async clearSessionTokens(): Promise<void> {
    activeChatSessionId = null;
    await secureStorage.clearAuthToken();
    bumpStoreAuthRevision();
  },

  async logout(): Promise<void> {
    abortActiveChatStream();
    activeChatSessionId = null;
    await secureStorage.clearAuthToken();
    bumpStoreAuthRevision();
  },

  resetChatSession(): void {
    activeChatSessionId = null;
  },

  abortActiveChatStream(): void {
    abortActiveChatStream();
  },

  /**
   * Probes `GET /health` with a 6s timeout and measures RTT latency.
   * Returns rich backend + AI service + local LLM model diagnostics.
   */
  async checkSystemHealth(overrideBaseUrl?: string): Promise<SystemHealthStatus> {
    const targetUrl =
      overrideBaseUrl && overrideBaseUrl.trim()
        ? normalizeApiBaseUrl(overrideBaseUrl)
        : resolveApiBaseUrl();
    const checkedAt = new Date().toISOString();
    const startedAt = Date.now();

    if (!targetUrl) {
      return {
        reachable: false,
        checkedAt,
        latencyMs: 0,
        aiServiceReachable: false,
        llmServerReachable: false,
        hasLoadedModel: false,
        loadedModels: [],
        activeChatModel: null,
        activeVisionModel: null,
        baseApiUrl: null,
        chatStore: null,
        aiMockFallback: false,
        errorMessage: 'Geçerli bir sunucu adresi bulunamadı.',
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${targetUrl}/health`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        },
        6000
      );
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }

      if (!res.ok) {
        return {
          reachable: false,
          checkedAt,
          latencyMs,
          aiServiceReachable: false,
          llmServerReachable: false,
          hasLoadedModel: false,
          loadedModels: [],
          activeChatModel: null,
          activeVisionModel: null,
          baseApiUrl: targetUrl,
          chatStore: null,
          aiMockFallback: false,
          errorMessage: parseErrorDetailFromText(
            rawText,
            res.status,
            `Sunucu HTTP ${res.status} yanıtı döndürdü.`
          ),
        };
      }

      const rawModels = Array.isArray(data?.loaded_models)
        ? data.loaded_models
        : Array.isArray(data?.loadedModels)
        ? data.loadedModels
        : [];
      const loadedModels = rawModels.map((m: unknown) => String(m)).filter(Boolean);
      const hasLoadedModel =
        typeof data?.has_loaded_model === 'boolean'
          ? data.has_loaded_model
          : typeof data?.hasLoadedModel === 'boolean'
          ? data.hasLoadedModel
          : loadedModels.length > 0;

      const activeChatModel =
        typeof data?.active_chat_model === 'string' && data.active_chat_model.trim()
          ? data.active_chat_model.trim()
          : typeof data?.activeChatModel === 'string' && data.activeChatModel.trim()
          ? data.activeChatModel.trim()
          : null;
      const activeVisionModel =
        typeof data?.active_vision_model === 'string' && data.active_vision_model.trim()
          ? data.active_vision_model.trim()
          : typeof data?.activeVisionModel === 'string' && data.activeVisionModel.trim()
          ? data.activeVisionModel.trim()
          : null;

      return {
        reachable: true,
        checkedAt,
        latencyMs,
        aiServiceReachable: Boolean(data?.ai_service_reachable ?? data?.aiServiceReachable),
        llmServerReachable: Boolean(data?.llm_server_reachable ?? data?.llmServerReachable),
        hasLoadedModel,
        loadedModels,
        activeChatModel,
        activeVisionModel,
        baseApiUrl:
          typeof data?.base_api_url === 'string' && data.base_api_url.trim()
            ? data.base_api_url.trim()
            : targetUrl,
        chatStore:
          typeof data?.chat_store === 'string' && data.chat_store.trim()
            ? data.chat_store.trim()
            : null,
        aiMockFallback: Boolean(data?.ai_mock_fallback ?? data?.aiMockFallback),
        errorMessage: null,
      };
    } catch (err: any) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const isAbort = err?.name === 'AbortError';
      return {
        reachable: false,
        checkedAt,
        latencyMs,
        aiServiceReachable: false,
        llmServerReachable: false,
        hasLoadedModel: false,
        loadedModels: [],
        activeChatModel: null,
        activeVisionModel: null,
        baseApiUrl: targetUrl,
        chatStore: null,
        aiMockFallback: false,
        errorMessage: isAbort
          ? 'Sunucu yanıt vermedi (6 sn zaman aşımı).'
          : 'Sunucuya ulaşılamadı. IP adresini ve ağ bağlantınızı kontrol edin.',
      };
    }
  },

  /** Analyzes a food image through the official backend pipeline. */
  async analyzeFoodImage(imageBase64OrDataUrl: string): Promise<RecognitionResponse> {
    if (isMockEnabled()) {
      await new Promise((r) => setTimeout(r, 1200));
      return MOCK_RECOGNITION;
    }

    if (imageBase64OrDataUrl.includes('://')) {
      throw new Error('Analize geçerli bir base64 görsel gönderilmedi.');
    }

    const cleanBase64 = imageBase64OrDataUrl.replace(/^data:image\/\w+;base64,/, '');
    const baseUrl = resolveApiBaseUrl();

    try {
      const response = await authorizedFetch(
        `${baseUrl}/nutrition/analyze-photo`,
        {
          method: 'POST',
          body: JSON.stringify({ image_base64: cleanBase64 }),
        },
        150000
      );

      if (!response.ok) {
        const message = await parseErrorDetailFromResponse(
          response,
          `Görsel analizi başarısız oldu (HTTP ${response.status}).`
        );
        throw new Error(message);
      }
      const data = await response.json();
      const detectedFoods = Array.isArray(data?.detectedFoods)
        ? data.detectedFoods.map((item: any) => ({
            ...item,
            nutritionSource: item?.nutritionSource ?? item?.nutrition_source ?? undefined,
            ingredients: normalizeIngredients(item?.ingredients),
          }))
        : [];
      return {
        ...data,
        plateName: data?.plateName ?? data?.plate_name ?? null,
        detectedFoods,
      };
    } catch (err: any) {
      console.warn('[analyzeFoodImage] Live API failed:', err);
      if (err?.name === 'AbortError') {
        throw new Error('Görsel analizi zaman aşımına uğradı. Lütfen tekrar deneyin.');
      }
      if (err instanceof Error && err.message && !/^Network request failed$/i.test(err.message)) {
        throw err;
      }
      throw new Error('AI tabağınıza şu anda ulaşamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  },

  /**
   * Send message to the dietary assistant chatbot with medical guardrail and client context
   * Communicates with backend POST /chat/message without exposing any AI API keys on the client
   */
  async sendChatMessage(
    messageText: string,
    context?: UserDietContext
  ): Promise<ChatMessage> {
    const medicalTriggered = isMedicalQuery(messageText);

    if (isMockEnabled()) {
      await new Promise((r) => setTimeout(r, 650));
      if (medicalTriggered) {
        return {
          id: `msg-${Date.now()}`,
          sender: 'assistant',
          content:
            'Sağlığınız her şeyden önemlidir. DietAI genel beslenme ve kalori rehberliği sunar; tıbbi tanı koyamaz ve ilaç tedavisi öneremez. Lütfen bu durumu mutlaka hekiminize veya uzman bir klinik diyetisyene danışınız.',
          timestamp: new Date().toISOString(),
          isMedicalWarning: true,
          safety_flag_triggered: true,
        };
      }
      const mockReply = generateContextualMockDietitianResponse(messageText, context);
      return {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        content: mockReply.content,
        timestamp: new Date().toISOString(),
        ...(mockReply.planSwap ? { planSwap: mockReply.planSwap } : {}),
      };
    }

    try {
      const baseUrl = resolveApiBaseUrl();
      const response = await authorizedFetch(
        `${baseUrl}/chat/message`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: messageText,
            user_context: context,
            ...(activeChatSessionId ? { session_id: activeChatSessionId } : {}),
          }),
        },
        150000
      );

      if (!response.ok) {
        const message = await parseErrorDetailFromResponse(
          response,
          `Sohbet servisi hata döndürdü (HTTP ${response.status}).`
        );
        throw new Error(message);
      }
      const data: any = await response.json();
      if (data.session_id) activeChatSessionId = String(data.session_id);
      const isWarning = Boolean(
        data.isMedicalWarning || data.safety_flag_triggered || medicalTriggered
      );
      return {
        ...data,
        isMedicalWarning: isWarning,
        safety_flag_triggered: isWarning,
        suggestedMeal: normalizeSuggestedMeal(data.suggestedMeal ?? data.suggested_meal),
        planSwap: normalizePlanSwap(data.planSwap ?? data.plan_swap),
      };
    } catch (err: any) {
      console.warn('[sendChatMessage] Live API failed:', err);
      if (err?.name === 'AbortError') {
        throw new Error('Diyetisyen yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.');
      }
      if (err instanceof Error && err.message && !/^Network request failed$/i.test(err.message)) {
        throw err;
      }
      throw new Error('Sunucuya şu anda ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  },

  /**
   * Streams assistant tokens live from POST /chat/stream via XMLHttpRequest SSE parsing
   * (native on React Native iOS/Android Hermes). Automatically falls back to /chat/message
   * ONLY on HTTP 404 or 405 (missing stream endpoint).
   */
  async streamChatMessage(
    messageText: string,
    context: UserDietContext | undefined,
    onDelta: (accumulatedText: string) => void
  ): Promise<ChatMessage> {
    const medicalTriggered = isMedicalQuery(messageText);

    if (isMockEnabled()) {
      const reply = await this.sendChatMessage(messageText, context);
      onDelta(reply.content);
      return reply;
    }

    const baseUrl = resolveApiBaseUrl();

    const runXhrStream = async (allowRetry: boolean): Promise<ChatMessage> => {
      const headers = await buildRequestHeaders();
      headers.Accept = 'text/event-stream';
      return new Promise<ChatMessage>((resolve, reject) => {
        abortActiveChatStream();
        const xhr = new XMLHttpRequest();
        activeChatXhr = xhr;
        xhr.open('POST', `${baseUrl}/chat/stream`, true);
        xhr.timeout = 150000;
        Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

        const clearXhrRef = () => {
          if (activeChatXhr === xhr) {
            activeChatXhr = null;
          }
        };

        let seenLength = 0;
        let sseBuffer = '';
        let accumulated = '';
        let finalId = `assistant-${Date.now()}`;
        let finalWarning = medicalTriggered;
        let finalSuggestedMeal: SuggestedMealAction | undefined;
        let finalPlanSwap: PlanSwapAction | undefined;
        let streamError: string | null = null;

        const processChunk = (rawChunk: string) => {
          sseBuffer += rawChunk;
          const lines = sseBuffer.split('\n');
          sseBuffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payloadStr = line.slice(5).trim();
            if (!payloadStr || payloadStr === '[DONE]') continue;
            try {
              const evt = JSON.parse(payloadStr);
              if (evt.error) {
                streamError = String(evt.error);
              }
              if (evt.session_id) {
                activeChatSessionId = String(evt.session_id);
              }
              if (typeof evt.delta === 'string' && evt.delta.length > 0) {
                accumulated += evt.delta;
                onDelta(accumulated);
              }
              if (evt.done) {
                if (evt.id) finalId = String(evt.id);
                if (evt.isMedicalWarning || evt.safety_flag_triggered) {
                  finalWarning = true;
                }
                const parsedMeal = normalizeSuggestedMeal(evt.suggestedMeal ?? evt.suggested_meal);
                if (parsedMeal) {
                  finalSuggestedMeal = parsedMeal;
                }
                const parsedSwap = normalizePlanSwap(evt.planSwap ?? evt.plan_swap);
                if (parsedSwap) {
                  finalPlanSwap = parsedSwap;
                }
              }
            } catch {
              // ignore partial JSON line
            }
          }
        };

        xhr.onprogress = () => {
          const nextText = xhr.responseText || '';
          if (nextText.length > seenLength) {
            const chunk = nextText.slice(seenLength);
            seenLength = nextText.length;
            processChunk(chunk);
          }
        };

        xhr.onload = () => {
          clearXhrRef();
          const nextText = xhr.responseText || '';
          if (nextText.length > seenLength) {
            processChunk(nextText.slice(seenLength));
          }
          if (sseBuffer.trim()) {
            processChunk('\n');
          }

          if (xhr.status === 401 && allowRetry) {
            tryRefreshSession()
              .then((refreshed) => {
                if (refreshed) {
                  runXhrStream(false).then(resolve).catch(reject);
                } else {
                  reject(
                    new Error(
                      parseErrorDetailFromText(
                        nextText,
                        401,
                        'Oturum süresi doldu. Lütfen Profil sekmesinden tekrar giriş yapın.'
                      )
                    )
                  );
                }
              })
              .catch(() =>
                reject(
                  new Error('Oturum süresi doldu. Lütfen Profil sekmesinden tekrar giriş yapın.')
                )
              );
            return;
          }

          if (xhr.status === 404 || xhr.status === 405) {
            this.sendChatMessage(messageText, context)
              .then((res) => {
                onDelta(res.content);
                resolve(res);
              })
              .catch(reject);
            return;
          }

          if (xhr.status >= 200 && xhr.status < 300 && !streamError && accumulated.trim()) {
            resolve({
              id: finalId,
              sender: 'assistant',
              content: accumulated.trim(),
              timestamp: new Date().toISOString(),
              isMedicalWarning: finalWarning,
              safety_flag_triggered: finalWarning,
              suggestedMeal: finalSuggestedMeal,
              planSwap: finalPlanSwap,
            });
          } else if (streamError) {
            reject(
              new Error(
                mapRawErrorToTurkish(
                  streamError,
                  xhr.status || 503,
                  'Yapay zekâ akışı sırasında bir hata oluştu.'
                )
              )
            );
          } else {
            reject(
              new Error(
                parseErrorDetailFromText(
                  nextText,
                  xhr.status,
                  `Sohbet akışı başarısız oldu (HTTP ${xhr.status}).`
                )
              )
            );
          }
        };

        xhr.onerror = () => {
          clearXhrRef();
          reject(
            new Error('Sunucuya bağlanılamadı. Ağ bağlantınızı ve sunucu adresini kontrol edin.')
          );
        };
        xhr.ontimeout = () => {
          clearXhrRef();
          reject(new Error('Diyetisyen yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.'));
        };
        xhr.onabort = () => {
          clearXhrRef();
          const abortErr = new Error('STREAM_ABORTED');
          abortErr.name = 'AbortError';
          reject(abortErr);
        };

        xhr.send(
          JSON.stringify({
            message: messageText,
            user_context: context,
            ...(activeChatSessionId ? { session_id: activeChatSessionId } : {}),
          })
        );
      });
    };

    return runXhrStream(true);
  },

  /**
   * Get personalized weekly meal plan
   */
  async getMealPlan(): Promise<MealPlanDay[]> {
    if (!isMockEnabled()) {
      try {
        const baseUrl = resolveApiBaseUrl();
        const response = await authorizedFetch(
          `${baseUrl}/nutrition/meal-plan`,
          {
            method: 'GET',
          },
          5000
        );
        if (response.ok) {
          return await response.json();
        }
        throw new Error(`Meal plan API error: ${response.status}`);
      } catch (err) {
        console.warn('Meal plan API failed:', err);
        throw err;
      }
    }

    return [
      {
        dayName: 'Pazartesi',
        breakfast: 'Yulaflı omlet, lor peyniri ve taze yeşillik',
        lunch: 'Izgara tavuk göğsü, kinoa ve zeytinyağlı salata',
        dinner: 'Fırın somon ve brokoli',
        snacks: ['1 porsiyon çiğ badem', 'Yeşil elma'],
        targetCalories: 1950,
      },
      {
        dayName: 'Salı',
        breakfast: 'Chia tohumlu yoğurt kasesi ve yaban mersini',
        lunch: 'Mercimek çorbası ve ızgara köfte',
        dinner: 'Zeytinyağlı taze fasulye ve cacık',
        snacks: ['Ceviz', 'Filtre kahve'],
        targetCalories: 1950,
      },
    ];
  },

  /**
   * Clinical BMR, TDEE, and Ideal Weight Calculation Engine
   * Connected to POST /api/v1/nutrition/calculate-bmr
   */
  async calculateBMR(payload: BMRCalculationRequest): Promise<BMRCalculationResponse> {
    const fallback = computeClinicalFallback(payload);

    if (!isMockEnabled()) {
      try {
        const baseUrl = resolveApiBaseUrl();
        const response = await authorizedFetch(
          `${baseUrl}/nutrition/calculate-bmr`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
          6000
        );

        if (response.ok) {
          const backendData = await response.json();
          return {
            ...fallback,
            ...backendData,
            bmi: backendData.bmi ?? fallback.bmi,
            bmr_formula_used: backendData.bmr_formula_used ?? fallback.bmr_formula_used,
            ideal_weight_kg: backendData.ideal_weight_kg ?? fallback.ideal_weight_kg,
            ideal_bmi_for_age: backendData.ideal_bmi_for_age ?? fallback.ideal_bmi_for_age,
            ideal_bmr: backendData.ideal_bmr ?? fallback.ideal_bmr,
            ideal_tdee: backendData.ideal_tdee ?? fallback.ideal_tdee,
            calculation_basis: backendData.calculation_basis ?? fallback.calculation_basis,
          };
        }
      } catch (err) {
        console.warn('Backend calculate-bmr API unavailable, using clinical engine fallback:', err);
      }
    }

    return fallback;
  },

  /**
   * Registers a new account and stores JWT access/refresh tokens in SecureStore.
   */
  async register(username: string, email: string, password: string): Promise<AuthTokenResponse> {
    const baseUrl = resolveApiBaseUrl();
    const res = await fetchWithTimeout(
      `${baseUrl}/auth/register`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      },
      10000
    );

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail =
        typeof data?.detail === 'string'
          ? data.detail
          : Array.isArray(data?.detail)
          ? data.detail.map((d: any) => d?.msg).filter(Boolean).join(', ')
          : `Kayıt başarısız (HTTP ${res.status})`;
      throw new Error(detail);
    }

    if (data?.access_token) {
      await secureStorage.setAuthToken(data.access_token);
    }
    if (data?.refresh_token) {
      await secureStorage.setRefreshToken(data.refresh_token);
    }
    bumpStoreAuthRevision();
    try {
      const store = useDietStore.getState();
      if (!store.activeDietPlan) {
        store.syncActiveDietPlan().catch(() => {});
      }
    } catch {
      // Ignore if store not ready
    }
    return data as AuthTokenResponse;
  },

  /**
   * Authenticates with username or email + password and stores JWT tokens in SecureStore.
   */
  async login(usernameOrEmail: string, password: string): Promise<AuthTokenResponse> {
    const baseUrl = resolveApiBaseUrl();
    const res = await fetchWithTimeout(
      `${baseUrl}/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          username_or_email: usernameOrEmail.trim(),
          password,
        }),
      },
      10000
    );

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail =
        typeof data?.detail === 'string'
          ? data.detail
          : `Giriş başarısız (HTTP ${res.status})`;
      throw new Error(detail);
    }

    if (data?.access_token) {
      await secureStorage.setAuthToken(data.access_token);
    }
    if (data?.refresh_token) {
      await secureStorage.setRefreshToken(data.refresh_token);
    }
    bumpStoreAuthRevision();
    try {
      const store = useDietStore.getState();
      if (!store.activeDietPlan) {
        store.syncActiveDietPlan().catch(() => {});
      }
    } catch {
      // Ignore if store not ready
    }
    return data as AuthTokenResponse;
  },

  /**
   * Fetches the authenticated user's basic account record (`GET /auth/me`).
   */
  async getMe(): Promise<BackendUser | null> {
    if (isMockEnabled()) return null;
    const token = await secureStorage.getAuthToken();
    if (!token) return null;

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(`${baseUrl}/auth/me`, { method: 'GET' }, 7000);
      if (!res.ok) return null;
      return (await res.json()) as BackendUser;
    } catch {
      return null;
    }
  },

  /**
   * Fetches the authenticated user's persisted clinical profile (`GET /users/me/profile`).
   */
  async getMyProfile(): Promise<BackendProfile | null> {
    if (isMockEnabled()) return null;
    const token = await secureStorage.getAuthToken();
    if (!token) return null;

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(`${baseUrl}/users/me/profile`, { method: 'GET' }, 7000);
      if (!res.ok) return null;
      return (await res.json()) as BackendProfile;
    } catch {
      return null;
    }
  },

  /**
   * Persists onboarding / profile updates to PostgreSQL (`PUT /users/me/profile`).
   */
  async updateMyProfile(payload: ProfileUpdatePayload): Promise<BackendProfile> {
    const baseUrl = resolveApiBaseUrl();
    const res = await authorizedFetch(
      `${baseUrl}/users/me/profile`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      10000
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail =
        typeof data?.detail === 'string'
          ? data.detail
          : `Profil güncellenemedi (HTTP ${res.status})`;
      throw new Error(detail);
    }
    return data as BackendProfile;
  },

  /**
   * Fetches conversation history from MongoDB (`GET /chat/history`).
   */
  async getChatHistory(sessionId?: string, limit = 30): Promise<ChatHistoryResponse> {
    if (isMockEnabled()) {
      return { session_id: null, messages: [] };
    }
    const baseUrl = resolveApiBaseUrl();
    const params = new URLSearchParams();
    if (sessionId) params.set('session_id', sessionId);
    params.set('limit', String(limit));

    const res = await authorizedFetch(
      `${baseUrl}/chat/history?${params.toString()}`,
      { method: 'GET' },
      8000
    );
    if (!res.ok) {
      return { session_id: null, messages: [] };
    }
    const data = await res.json();
    const rawMessages = Array.isArray(data?.messages) ? data.messages : [];
    const messages: ChatMessage[] = rawMessages.map((m: any, idx: number) => ({
      id: String(m.id ?? `hist-${idx}`),
      sender: m.sender === 'user' ? 'user' : 'assistant',
      content: String(m.content ?? ''),
      timestamp: formatDisplayTime(m.timestamp),
      isMedicalWarning: Boolean(m.isMedicalWarning || m.safety_flag_triggered),
      safety_flag_triggered: Boolean(m.safety_flag_triggered || m.isMedicalWarning),
      suggestedMeal: normalizeSuggestedMeal(m.suggestedMeal ?? m.suggested_meal),
      planSwap: normalizePlanSwap(m.planSwap ?? m.plan_swap),
    }));

    return {
      session_id: data?.session_id ?? null,
      messages,
    };
  },

  /**
   * Clears chat history in MongoDB (`DELETE /chat/history`).
   */
  async clearChatHistory(sessionId?: string): Promise<{ deleted_turns: number }> {
    activeChatSessionId = null;
    if (isMockEnabled()) {
      return { deleted_turns: 0 };
    }
    const baseUrl = resolveApiBaseUrl();
    const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
    const res = await authorizedFetch(
      `${baseUrl}/chat/history${query}`,
      { method: 'DELETE' },
      7000
    );
    if (!res.ok) {
      return { deleted_turns: 0 };
    }
    return (await res.json()) as { deleted_turns: number };
  },

  /**
   * Persists a logged meal to PostgreSQL (`POST /nutrition/meals`).
   * Best-effort: returns `{ id }` on success or `null` if guest/offline.
   */
  async createMealLog(
    meal: Omit<LoggedMealItem, 'id' | 'loggedAt'> | LoggedMealItem
  ): Promise<{ id: number } | null> {
    if (isMockEnabled()) return null;
    const token = await secureStorage.getAuthToken();
    if (!token) return null;

    try {
      const baseUrl = resolveApiBaseUrl();
      const safeName = (meal.name || 'Öğün').trim().slice(0, 120) || 'Öğün';
      const safePortion = Math.max(0, Number(meal.portionGrams) || 0);
      const safeCalories = Math.max(0, Number(meal.calories) || 0);
      const safeProtein = Math.max(0, Number(meal.proteinGrams) || 0);
      const safeCarbs = Math.max(0, Number(meal.carbsGrams) || 0);
      const safeFat = Math.max(0, Number(meal.fatGrams) || 0);
      const safeFiber = Math.max(0, Number(meal.fiberGrams ?? 0) || 0);

      const payload = {
        meal_type: meal.mealType,
        name: safeName,
        portion_grams: safePortion,
        calories: safeCalories,
        protein_grams: safeProtein,
        carbs_grams: safeCarbs,
        fat_grams: safeFat,
        fiber_grams: safeFiber,
        items: [
          {
            food_name: safeName,
            portion_grams: safePortion,
            confidence_score: 1.0,
            calories: safeCalories,
            protein_grams: safeProtein,
            carbs_grams: safeCarbs,
            fat_grams: safeFat,
            fiber_grams: safeFiber,
          },
        ],
      };

      const res = await authorizedFetch(
        `${baseUrl}/nutrition/meals`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        8000
      );
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      const id = Number(data?.id ?? data?.meal_id);
      return Number.isFinite(id) && id > 0 ? { id } : null;
    } catch {
      return null;
    }
  },

  /**
   * Fetches today's persisted meals from PostgreSQL (`GET /nutrition/meals/today`).
   */
  async getTodayMeals(): Promise<LoggedMealItem[]> {
    if (isMockEnabled()) return [];
    const token = await secureStorage.getAuthToken();
    if (!token) return [];

    try {
      const baseUrl = resolveApiBaseUrl();
      let res = await authorizedFetch(`${baseUrl}/nutrition/meals/today`, { method: 'GET' }, 8000);
      if (res.status === 404) {
        res = await authorizedFetch(`${baseUrl}/nutrition/meals`, { method: 'GET' }, 8000);
      }
      if (!res.ok) return [];
      const raw = await res.json();
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.meals) ? raw.meals : [];

      return list
        .filter((entry: any) => entry && typeof entry === 'object')
        .map((entry: any, idx: number): LoggedMealItem => {
          const items = Array.isArray(entry.detected_items)
            ? entry.detected_items
            : Array.isArray(entry.items)
            ? entry.items
            : [];
          const combinedName =
            entry.name ||
            entry.food_name ||
            (items.length > 0
              ? items.map((it: any) => it.food_name || it.name).filter(Boolean).join(' + ')
              : 'Kayıtlı Öğün');
          const totalPortion =
            Number(entry.portion_grams ?? entry.portionGrams) ||
            items.reduce((acc: number, it: any) => acc + Number(it.portion_grams ?? 0), 0) ||
            150;
          const backendId = Number(entry.id);

          return {
            id: Number.isFinite(backendId) ? `pg-meal-${backendId}` : `pg-meal-${idx}-${Date.now()}`,
            backendMealId: Number.isFinite(backendId) ? backendId : undefined,
            name: String(combinedName),
            portionGrams: Math.round(totalPortion),
            mealType: normalizeMealType(entry.meal_type ?? entry.mealType),
            calories: Math.round(Number(entry.total_calories ?? entry.calories ?? 0)),
            proteinGrams:
              Math.round(Number(entry.total_protein_g ?? entry.protein_grams ?? entry.proteinGrams ?? 0) * 10) /
              10,
            carbsGrams:
              Math.round(Number(entry.total_carbs_g ?? entry.carbs_grams ?? entry.carbsGrams ?? 0) * 10) /
              10,
            fatGrams:
              Math.round(Number(entry.total_fat_g ?? entry.fat_grams ?? entry.fatGrams ?? 0) * 10) /
              10,
            fiberGrams:
              Math.round(Number(entry.total_fiber_g ?? entry.fiber_grams ?? entry.fiberGrams ?? 0) * 10) /
              10,
            loggedAt: formatDisplayTime(entry.logged_at ?? entry.loggedAt),
          };
        });
    } catch {
      return [];
    }
  },

  /**
   * Deletes a meal log from PostgreSQL (`DELETE /nutrition/meals/{mealId}`).
   */
  async deleteMealLog(mealId: number): Promise<boolean> {
    if (isMockEnabled()) return false;
    const token = await secureStorage.getAuthToken();
    if (!token) return false;

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(
        `${baseUrl}/nutrition/meals/${encodeURIComponent(String(mealId))}`,
        { method: 'DELETE' },
        7000
      );
      return res.ok;
    } catch {
      return false;
    }
  },

  /**
   * Generates a 6-slot daily clinical diet plan (`POST /diet-plan/generate`).
   * Falls back seamlessly to the local offline exchange engine if mock mode is on or backend fails.
   */
  async generateDietPlan(opts?: {
    targetKcal?: number;
    styleNote?: string;
    intensity?: PlanIntensity;
    proteinLevel?: PlanProteinLevel;
    goal?: PlanGoalInput;
    gender?: 'male' | 'female';
    age?: number;
    clinicalRisks?: Record<string, boolean>;
  }): Promise<DietPlan> {
    if (isMockEnabled()) {
      await new Promise((r) => setTimeout(r, 350));
      return generateDietPlanOffline(opts);
    }

    try {
      const baseUrl = resolveApiBaseUrl();
      const payload: Record<string, unknown> = {};
      if (typeof opts?.targetKcal === 'number' && Number.isFinite(opts.targetKcal) && opts.targetKcal > 0) {
        payload.target_kcal = opts.targetKcal;
      }
      if (opts?.styleNote && opts.styleNote.trim()) {
        payload.style_note = opts.styleNote.trim().slice(0, 200);
      }
      if (opts?.intensity) {
        payload.intensity = opts.intensity;
      }
      if (opts?.proteinLevel) {
        payload.protein_level = opts.proteinLevel;
      }
      if (opts?.goal) {
        payload.goal = normalizePlanGoal(opts.goal);
      }
      if (opts?.gender) {
        payload.gender = opts.gender;
      }
      if (typeof opts?.age === 'number' && Number.isFinite(opts.age) && opts.age > 0) {
        payload.age = Math.round(opts.age);
      }
      if (opts?.clinicalRisks) {
        payload.clinical_risks = opts.clinicalRisks;
      }

      const res = await authorizedFetch(
        `${baseUrl}/diet-plan/generate`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        110000
      );

      if (!res.ok) {
        throw new Error(`Diet plan generate error: HTTP ${res.status}`);
      }

      const data = await res.json();
      const mapped = mapBackendDietPlanToClient(data);
      if (mapped.slots.length > 0) {
        return {
          ...mapped,
          intensity: mapped.intensity ?? opts?.intensity ?? 'moderate',
          proteinLevel: mapped.proteinLevel ?? opts?.proteinLevel ?? 'standard',
        };
      }
      return generateDietPlanOffline(opts);
    } catch (err) {
      console.warn('[generateDietPlan] Live API failed, falling back to offline engine:', err);
      return generateDietPlanOffline(opts);
    }
  },

  /**
   * Fetches the authenticated user's persisted active diet plan (`GET /diet-plan/active`).
   * Returns `null` when unauthenticated, in mock mode, on 404, or on network error.
   */
  async getActiveDietPlan(): Promise<DietPlan | null> {
    if (isMockEnabled()) return null;
    const token = await secureStorage.getAuthToken();
    if (!token) return null;

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(`${baseUrl}/diet-plan/active`, { method: 'GET' }, 8000);
      if (!res.ok) return null;
      const data = await res.json();
      const mapped = mapBackendDietPlanToClient(data);
      return mapped.slots.length > 0 ? mapped : null;
    } catch {
      return null;
    }
  },

  /**
   * Regenerates equal-value Turkish instructions for a single slot (`POST /diet-plan/regenerate-slot`).
   * Falls back to `regenerateSlotOffline` when mock mode is enabled or backend fails.
   */
  async regenerateDietPlanSlot(
    plan: DietPlan,
    slotId: DietPlanSlotId,
    styleNote?: string
  ): Promise<DietPlanSlot> {
    const existingSlot = plan.slots.find((s) => s.slotId === slotId) ?? plan.slots[0];

    if (isMockEnabled()) {
      await new Promise((r) => setTimeout(r, 300));
      return regenerateSlotOffline(existingSlot, styleNote);
    }

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(
        `${baseUrl}/diet-plan/regenerate-slot`,
        {
          method: 'POST',
          body: JSON.stringify({
            plan: mapClientDietPlanToBackend(plan),
            slot_id: slotId,
            ...(styleNote && styleNote.trim() ? { style_note: styleNote.trim().slice(0, 200) } : {}),
          }),
        },
        75000
      );

      if (!res.ok) {
        throw new Error(`Regenerate slot error: HTTP ${res.status}`);
      }

      const data = await res.json();
      const idx = Math.max(
        0,
        DIET_PLAN_SLOTS_META.findIndex((m) => m.slotId === slotId)
      );
      const mapped = mapBackendSlotToClient(data, idx);
      if (mapped.instructions.length > 0) {
        return mapped;
      }
      return regenerateSlotOffline(existingSlot, styleNote);
    } catch (err) {
      console.warn('[regenerateDietPlanSlot] Live API failed, falling back to offline engine:', err);
      return regenerateSlotOffline(existingSlot, styleNote);
    }
  },

  /**
   * Applies an explicit instruction swap to a single slot (`PATCH /diet-plan/slot`),
   * preserving exchanges and macro targets on the user's active persisted diet plan.
   */
  async patchDietPlanSlot(
    slotId: DietPlanSlotId,
    instructions: string[],
    planId?: string
  ): Promise<DietPlanSlot | null> {
    const cleanInstructions = instructions
      .map((line) => String(line ?? '').trim())
      .filter((line) => line.length > 0);
    if (cleanInstructions.length === 0 || isMockEnabled()) {
      return null;
    }

    const token = await secureStorage.getAuthToken();
    if (!token) return null;

    try {
      const baseUrl = resolveApiBaseUrl();
      const res = await authorizedFetch(
        `${baseUrl}/diet-plan/slot`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            slot_id: slotId,
            instructions: cleanInstructions,
            ...(planId ? { plan_id: planId } : {}),
          }),
        },
        10000
      );
      if (!res.ok) return null;
      const data = await res.json();
      const idx = Math.max(
        0,
        DIET_PLAN_SLOTS_META.findIndex((m) => m.slotId === slotId)
      );
      const mapped = mapBackendSlotToClient(data, idx);
      return mapped.instructions.length > 0 ? mapped : null;
    } catch {
      return null;
    }
  },

  /**
   * Searches foods via backend server-cached Open Food Facts + Turkish catalog (`GET /nutrition/search?q=...`).
   */
  async searchFoods(query: string, limit = 10): Promise<BackendFoodSearchItem[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery || isMockEnabled()) return [];

    const baseUrl = resolveApiBaseUrl();
    const res = await authorizedFetch(
      `${baseUrl}/nutrition/search?q=${encodeURIComponent(cleanQuery)}&limit=${limit}`,
      { method: 'GET' },
      7000
    );
    if (!res.ok) {
      throw new Error(`Food search error: HTTP ${res.status}`);
    }

    const data = await res.json();
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data?.items)
      ? data.items
      : [];

    return rawList
      .filter((item: any) => item && typeof item === 'object' && (item.name || item.food_name))
      .map((item: any, idx: number): BackendFoodSearchItem => {
        const rawFiber = item.fiberPer100g ?? item.fiber_per_100g ?? item.fiber;
        return {
          id: String(item.id ?? `be-food-${idx}-${Date.now()}`),
          name: String(item.name ?? item.food_name).trim(),
          brand: item.brand ?? null,
          category: item.category ?? item.category_label ?? null,
          defaultGrams: Math.max(
            1,
            Math.round(
              Number(item.defaultGrams ?? item.default_grams ?? item.serving_grams ?? item.portion_grams ?? 100) || 100
            )
          ),
          caloriesPer100g: Math.round(
            Number(item.caloriesPer100g ?? item.calories_per_100g ?? item.calories ?? 0) || 0
          ),
          proteinPer100g:
            Math.round(
              (Number(item.proteinPer100g ?? item.protein_per_100g ?? item.protein ?? 0) || 0) * 10
            ) / 10,
          carbsPer100g:
            Math.round(
              (Number(item.carbsPer100g ?? item.carbs_per_100g ?? item.carbs ?? 0) || 0) * 10
            ) / 10,
          fatPer100g:
            Math.round(
              (Number(item.fatPer100g ?? item.fat_per_100g ?? item.fat ?? 0) || 0) * 10
            ) / 10,
          fiberPer100g:
            rawFiber !== undefined && rawFiber !== null && Number.isFinite(Number(rawFiber))
              ? Math.round(Number(rawFiber) * 10) / 10
              : undefined,
          allergens: Array.isArray(item.allergens) ? item.allergens.map(String) : undefined,
          source: item.source ? String(item.source) : 'backend',
        };
      });
  },
};

export function computeClinicalFallback(payload: BMRCalculationRequest): BMRCalculationResponse {
  // Pure clinical calculation fallback mirroring backend calculations.py (upgraded from diet_app)
  const weight = payload.weight_kg;
  const height = payload.height_cm;
  const age = payload.age;
  const gender = payload.gender;
  const bmi = parseFloat((weight / ((height / 100) ** 2)).toFixed(2));
  const isObese = bmi >= 30;

  // 1. Smart BMR Switch: Revised Harris-Benedict (BMI < 30) vs Mifflin-St Jeor (BMI >= 30)
  let bmr: number;
  let bmrFormula: 'revised_harris_benedict' | 'mifflin_st_jeor';
  if (!isObese) {
    bmrFormula = 'revised_harris_benedict';
    if (gender === 'male') {
      bmr = 88.362 + 13.397 * weight + 4.799 * height - 5.677 * age;
    } else {
      bmr = 447.593 + 9.247 * weight + 3.098 * height - 4.33 * age;
    }
  } else {
    bmrFormula = 'mifflin_st_jeor';
    if (gender === 'male') {
      bmr = 10 * weight + 6.25 * height - 5 * age + 5;
    } else {
      bmr = 10 * weight + 6.25 * height - 5 * age - 161;
    }
  }
  bmr = parseFloat(bmr.toFixed(2));

  // 2. Activity Multiplier
  let activityFactor = 1.55;
  let activityLevelName = 'moderate';
  if (payload.does_sports === false) {
    activityFactor = 1.2;
    activityLevelName = 'sedentary';
  } else if (payload.activity_factor) {
    activityFactor = payload.activity_factor;
  } else if (payload.sports_days_per_week !== undefined) {
    const days = payload.sports_days_per_week;
    if (days === 0) {
      activityFactor = 1.2;
      activityLevelName = 'sedentary';
    } else if (days <= 2) {
      activityFactor = 1.375;
      activityLevelName = 'light';
    } else if (days <= 4) {
      activityFactor = 1.55;
      activityLevelName = 'moderate';
    } else if (days <= 6) {
      activityFactor = 1.725;
      activityLevelName = 'active';
    } else {
      activityFactor = 1.9;
      activityLevelName = 'very_active';
    }
  } else if (payload.activity_level) {
    activityLevelName = payload.activity_level;
    const map: Record<string, number> = {
      sedentary: 1.2,
      light: 1.375,
      moderate: 1.55,
      active: 1.725,
      very_active: 1.9,
    };
    activityFactor = map[payload.activity_level] || 1.55;
  }

  const tdee = parseFloat((bmr * activityFactor).toFixed(2));

  // 3. Age-adjusted Ideal BMI (21-26 incl. 65+) & Ideal Weight
  let idealBmi = 22;
  let idealBmiAgeRange = '25-34 yaş';
  if (age <= 24) {
    idealBmi = 21;
    idealBmiAgeRange = '19-24 yaş';
  } else if (age <= 34) {
    idealBmi = 22;
    idealBmiAgeRange = '25-34 yaş';
  } else if (age <= 44) {
    idealBmi = 23;
    idealBmiAgeRange = '35-44 yaş';
  } else if (age <= 54) {
    idealBmi = 24;
    idealBmiAgeRange = '45-54 yaş';
  } else if (age <= 64) {
    idealBmi = 25;
    idealBmiAgeRange = '55-64 yaş';
  } else {
    idealBmi = 26;
    idealBmiAgeRange = '65+ yaş';
  }

  const idealWeightKg = parseFloat((idealBmi * ((height / 100) ** 2)).toFixed(2));

  // Ideal BMR & TDEE (backward compatible)
  let idealBmr: number;
  if (idealBmi < 30) {
    idealBmr =
      gender === 'male'
        ? 88.362 + 13.397 * idealWeightKg + 4.799 * height - 5.677 * age
        : 447.593 + 9.247 * idealWeightKg + 3.098 * height - 4.33 * age;
  } else {
    idealBmr =
      gender === 'male'
        ? 10 * idealWeightKg + 6.25 * height - 5 * age + 5
        : 10 * idealWeightKg + 6.25 * height - 5 * age - 161;
  }
  idealBmr = parseFloat(idealBmr.toFixed(2));
  const idealTdee = parseFloat((idealBmr * activityFactor).toFixed(2));

  // Adjusted Weight (BMI >= 30) & Practical BMR (diet_app Card 2)
  const adjustedWeightKg = isObese
    ? parseFloat((((weight - idealWeightKg) * 0.25) + idealWeightKg).toFixed(2))
    : null;
  const practicalFactor = gender === 'male' ? 1.0 : 0.95;
  const practicalRefWeight = isObese && adjustedWeightKg !== null ? adjustedWeightKg : idealWeightKg;
  const practicalBmr = parseFloat((24 * practicalFactor * practicalRefWeight).toFixed(2));
  const practicalTdee = parseFloat((practicalBmr * activityFactor).toFixed(2));
  const practicalBmrFormula = `24 × ${gender === 'male' ? '1' : '0.95'} × ${isObese ? 'Düzeltilmiş Kilo' : 'İdeal Kilo'}`;
  const recommendedWaterMl = Math.round(weight * 35);

  // 4. Target Calories based on calculation_basis and goal
  const calculationBasis = payload.calculation_basis || 'current';
  const baseTdee =
    calculationBasis === 'adjusted'
      ? practicalTdee
      : calculationBasis === 'ideal'
      ? idealTdee
      : tdee;

  let targetCalories = baseTdee;
  const goal = payload.goal || 'maintenance';
  if (goal === 'weight_loss') {
    targetCalories = Math.max(1200, baseTdee - 400);
  } else if (goal === 'muscle_gain') {
    targetCalories = baseTdee + 300;
  }
  targetCalories = parseFloat(Math.max(1200, targetCalories).toFixed(2));

  // 5. Recommended Macronutrients (30% Protein, 40% Carbs, 30% Fat)
  const recommendedProteinG = parseFloat(((targetCalories * 0.3) / 4).toFixed(1));
  const recommendedCarbsG = parseFloat(((targetCalories * 0.4) / 4).toFixed(1));
  const recommendedFatG = parseFloat(((targetCalories * 0.3) / 9).toFixed(1));

  return {
    bmi,
    is_obese: isObese,
    bmr_formula_used: bmrFormula,
    bmr,
    tdee,
    activity_level: activityLevelName,
    activity_factor: activityFactor,
    ideal_bmi_for_age: idealBmi,
    ideal_bmi_age_range: idealBmiAgeRange,
    ideal_weight_kg: idealWeightKg,
    ideal_bmr: idealBmr,
    ideal_tdee: idealTdee,
    adjusted_weight_kg: adjustedWeightKg,
    practical_bmr: practicalBmr,
    practical_tdee: practicalTdee,
    practical_bmr_formula: practicalBmrFormula,
    recommended_water_ml: recommendedWaterMl,
    calculation_basis: calculationBasis,
    target_calories: targetCalories,
    recommended_protein_g: recommendedProteinG,
    recommended_carbs_g: recommendedCarbsG,
    recommended_fat_g: recommendedFatG,
  };
}

function detectRequestedSlotId(query: string): DietPlanSlotId {
  if (query.includes('kahvalt') || query.includes('sabah')) return 'breakfast';
  if (query.includes('öğle') || query.includes('ogle')) return 'lunch';
  if (query.includes('akşam') || query.includes('aksam')) return 'dinner';
  if (query.includes('gece') || query.includes('ara öğün 3') || query.includes('ara ogun 3')) {
    return 'snack3';
  }
  if (query.includes('kuşluk') || query.includes('ara öğün 1') || query.includes('ara ogun 1')) {
    return 'snack1';
  }
  if (
    query.includes('ikindi') ||
    query.includes('ara öğün 2') ||
    query.includes('ara ogun 2') ||
    query.includes('ara öğün') ||
    query.includes('ara ogun')
  ) {
    return 'snack2';
  }
  return 'dinner';
}

/**
 * Deterministic offline dietary assistant responder with client context awareness
 * and real `planSwap` suggestions using `regenerateSlotOffline`.
 */
export function generateContextualMockDietitianResponse(
  userPrompt: string,
  context?: UserDietContext
): { content: string; planSwap?: PlanSwapAction } {
  const query = userPrompt.toLocaleLowerCase('tr-TR');

  const remainingCals = context?.remainingCalories ?? 500;
  const targetCals = context?.targetCalories ?? 2000;
  const consumedCals = context?.consumedCalories ?? 1500;
  const proteinTarget = context?.targetProtein ?? 130;
  const consumedProtein = context?.consumedProtein ?? 75;
  const waterIntake = context?.waterIntakeMl ?? 1250;
  const waterGoal = context?.waterGoalMl ?? 2500;
  const goalStr =
    context?.goal === 'weight_loss'
      ? 'kilo verme / yağ yakımı'
      : context?.goal === 'muscle_gain'
      ? 'kas kazanımı'
      : 'sağlıklı kilo koruma';

  const asksSwap =
    query.includes('değiştir') ||
    query.includes('degistir') ||
    query.includes('alternatif');

  if (asksSwap) {
    let activePlan: DietPlan | null = null;
    try {
      activePlan = useDietStore.getState().activeDietPlan;
    } catch {
      activePlan = null;
    }

    const slotId = detectRequestedSlotId(query);
    const basePlan =
      activePlan ?? generateDietPlanOffline({ targetKcal: context?.targetCalories ?? 2000 });
    const targetSlot = basePlan.slots.find((s) => s.slotId === slotId) ?? basePlan.slots[0];

    if (targetSlot) {
      const swappedSlot = regenerateSlotOffline(targetSlot, userPrompt);
      const planSwap: PlanSwapAction = {
        slotId: targetSlot.slotId,
        instructions: swappedSlot.instructions,
        reason: `Eşdeğer ${targetSlot.targetKcal} kcal ve besin değişimi dengesi korundu`,
      };
      const bulletLines = swappedSlot.instructions.map((line) => `• ${line}`).join('\n');
      return {
        content: `**${targetSlot.label}** (${targetSlot.time} • ~${targetSlot.targetKcal} kcal) için eşdeğer porsiyonlu yeni alternatifinizi hazırladım:\n\n${bulletLines}\n\nAşağıdaki **"Plana Uygula"** kartına dokunarak bu değişikliği aktif planınıza anında işleyebilirsiniz.`,
        planSwap,
      };
    }
  }

  if (
    context?.activePlan &&
    (query.includes('plan') || query.includes('uydum') || query.includes('değerlendir'))
  ) {
    const plan = context.activePlan;
    const completedCount = plan.slots.filter((s) => s.done).length;
    const totalCount = plan.slots.length;

    if (query.includes('uydum') || query.includes('değerlendir')) {
      const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
      const pendingSlots = plan.slots.filter((s) => !s.done).map((s) => `${s.label} (${s.time})`);
      return {
        content: `**${plan.title}** planınızda bugün **${completedCount}/${totalCount}** öğünü (%${pct}) tamamladınız.\n\n• **Tüketilen / Hedef:** ${consumedCals} / ${targetCals} kcal\n• **Kalan öğünler:** ${pendingSlots.length > 0 ? pendingSlots.join(', ') : 'Tüm öğünler tamamlandı!'}\n\nKalan öğünlerde porsiyon dengesini koruyarak günü mükemmel kapatabilirsiniz!`,
      };
    }

    const slotLines = plan.slots
      .map(
        (s) =>
          `${s.done ? '✓' : '○'} **${s.time} ${s.label}** (${s.targetKcal} kcal): ${s.instructions.join(', ')}`
      )
      .join('\n');
    return {
      content: `Bugünkü aktif planınız (**${plan.title}** — ${plan.targetKcal} kcal):\n\n${slotLines}\n\nTamamladığınız öğünleri ana ekrandan işaretleyebilir veya istediğiniz öğünü eşdeğer alternatifle değiştirebilirsiniz!`,
    };
  }

  if (query.includes('protein')) {
    const remainingProtein = Math.max(0, proteinTarget - consumedProtein);
    return {
      content: `Günlük protein hedefiniz **${proteinTarget}g**; şu ana kadar **${consumedProtein}g** tükettiniz. Kalan **${remainingProtein}g** proteini tamamlamak için:\n\n• **Izgara Somon / Tavuk Göğsü** (150g ~ 35g protein)\n• **Lor Peynirli Omlet** (2 yumurta + 50g lor ~ 22g protein)\n• **Süzme Yoğurt & Kinoa Kasesi** (~ 15g protein)\n\nÖğünlerinize ekleyerek hedefinizi rahatça yakalayabilirsiniz!`,
    };
  }

  if (query.includes('su') || query.includes('hidrasyon')) {
    const remainingWater = Math.max(0, waterGoal - waterIntake);
    return {
      content: `Harika bir konu! Günlük su hedefiniz **${waterGoal} ml**, şu ana kadar kaydedilen miktar: **${waterIntake} ml**.\n\nHedefe ulaşmak için yaklaşık **${remainingWater} ml** daha su içmeniz metabolizma hızınızı ve tokluk kontrolünüzü destekleyecektir. Küçük yudumlarla gün içine yaymayı unutmayın!`,
    };
  }

  if (
    query.includes('kalori') ||
    query.includes('kilo') ||
    query.includes('bmr') ||
    query.includes('hedef')
  ) {
    return {
      content: `Mevcut beslenme profiliniz:\n\n• **Günlük Hedef:** ${targetCals} kcal (${goalStr})\n• **Tüketilen:** ${consumedCals} kcal\n• **Kalan Kalori Hakkı:** ${remainingCals} kcal\n• **BMR (Bazal Metabolizma):** ${context?.bmr ?? 1750} kcal\n\nKalan bütçenizi lifli sebzeler ve kaliteli proteinlerle dengeli şekilde kullanabilirsiniz!`,
    };
  }

  if (query.includes('akşam') || query.includes('gece')) {
    return {
      content: `Akşam saatlerinde sindirimi kolay, glisemik indeksi düşük alternatifler uyku kalitenizi ve gece yağ yakımını destekler.\n\nKalan **${remainingCals} kcal** bütçeniz için önerilerim:\n• **Buharda Brokoli & Fırın Somon** (Hafif ve omega-3 zengini)\n• **Zeytinyağlı Enginar veya Taze Fasulye** eşliğinde cacık\n• **Izgara Hindi Göğsü ve Roka Salatası**`,
    };
  }

  if (query.includes('kahvaltı') || query.includes('sabah')) {
    return {
      content: `Güne kan şekerini dengede tutan protein ağırlıklı bir kahvaltıyla başlamak gün boyu gereksiz atıştırma isteklerini sıfırlar.\n\nÖrnek dengeli tabak:\n• 2 adet haşlanmış veya çırpılmış yumurta\n• Çeyrek avokado ve bol dereotu/maydanoz\n• 30g lor veya sepet peyniri\n• İsteğe bağlı 1 dilim tam buğday ekmeği`,
    };
  }

  if (
    query.includes('tatlı') ||
    query.includes('şeker') ||
    query.includes('kriz') ||
    query.includes('ara öğün')
  ) {
    return {
      content: `Tatlı veya atıştırmalık krizlerinde kalori dengenizi bozmadan keyif alabileceğiniz temiz alternatifler:\n\n• **Tarçınlı Yeşil Elma Dilimleri:** Tarçın kan şekerini anında dengeler\n• **1-2 Kare Bitter Çikolata (%80+)** ve 5-6 adet çiğ badem\n• **Kakaolu Chia Puding:** Yoğurt veya badem sütüyle hazırlanmış hafif ara öğün`,
    };
  }

  if (query.includes('kahve') || query.includes('kafein')) {
    return {
      content: `Filtre kahve veya sade Türk kahvesi neredeyse 0 kaloridir ve metabolizma hızını geçici olarak %3-5 artırabilir. Ancak şuruplu veya kremalı kahveler farkında olmadan 250-400 kcal ekleyebilir. Sade veya az yağlı sütle tercih etmek en idealidir.`,
    };
  }

  return {
    content: `Beslenme ve makro hedeflerinizi titizlikle takip ediyorum! Günlük ${targetCals} kcal bütçenizde kalan **${remainingCals} kcal** hakkınızı temiz gıdalarla değerlendirebilirsiniz. Öğün fikirleri, besin kalori değerleri veya alternatif tarifler için dilediğinizi sorabilirsiniz.`,
  };
}

export function generateContextualMockDietitianReply(
  userPrompt: string,
  context?: UserDietContext
): string {
  return generateContextualMockDietitianResponse(userPrompt, context).content;
}
