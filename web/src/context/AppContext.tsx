import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  api,
  clearTokens,
  getAccessToken,
  getApiBaseUrl,
  setApiBaseUrl,
  setTelemetryListener,
} from '../api/client';
import type {
  BMRCalculationRequest,
  BMRCalculationResponse,
  ClinicalRisksPayload,
  DietPlan,
  DietPlanSlot,
  ExchangeCalculationResponse,
  FoodsCatalogResponse,
  HealthResponse,
  LoggedMeal,
  MealDistributionResponse,
  MealLogRead,
  MealSlotId,
  ProfileRead,
  TabKey,
  TelemetryEntry,
  UserDietContext,
  UserRead,
} from '../api/types';
import {
  SLOT_MEAL_TYPE,
  buildSlotMealName,
  getTodayDateKey,
} from '../components/plan/planHelpers';

const STORAGE_ACTIVE_PLAN = 'dietai_active_diet_plan';
const STORAGE_PLAN_COMPLETIONS = 'dietai_plan_completions';

type PlanCompletionsMap = Record<string, Partial<Record<MealSlotId, string>>>;

function loadStoredPlan(): DietPlan | null {
  try {
    const raw = localStorage.getItem(STORAGE_ACTIVE_PLAN);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DietPlan;
    if (parsed && typeof parsed.id === 'string' && Array.isArray(parsed.slots)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function loadStoredCompletions(): PlanCompletionsMap {
  try {
    const raw = localStorage.getItem(STORAGE_PLAN_COMPLETIONS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PlanCompletionsMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface AppContextValue {
  activeTab: TabKey;
  setActiveTab: (tab: TabKey) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  phoneFrame: boolean;
  togglePhoneFrame: () => void;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  apiBaseUrl: string;
  updateApiBaseUrl: (url: string) => void;

  health: HealthResponse | null;
  healthError: string | null;
  refreshHealth: () => Promise<void>;

  user: UserRead | null;
  savedProfile: ProfileRead | null;
  setAuthSession: (user: UserRead) => void;
  logout: () => void;
  refreshAccount: () => Promise<void>;

  fullName: string;
  setFullName: (v: string) => void;
  profileInput: BMRCalculationRequest;
  setProfileInput: React.Dispatch<React.SetStateAction<BMRCalculationRequest>>;
  clinicalResult: BMRCalculationResponse | null;
  recalculateClinical: (override?: BMRCalculationRequest) => Promise<BMRCalculationResponse | null>;
  saveProfileToDb: () => Promise<ProfileRead | null>;

  foodsCatalog: FoodsCatalogResponse | null;
  exchangeCounts: Record<string, number>;
  setExchangeCounts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  exchangeResult: ExchangeCalculationResponse | null;
  recalculateExchanges: (
    counts?: Record<string, number>,
    targetOverride?: number
  ) => Promise<ExchangeCalculationResponse | null>;
  mealDistribution: MealDistributionResponse | null;
  runAutoDistribute: (counts?: Record<string, number>) => Promise<MealDistributionResponse | null>;
  updateMatrixCell: (slotId: MealSlotId, foodId: string, value: number) => Promise<void>;
  polishedMeals: Record<string, string[]>;
  polishedNotes: string;
  setPolishedNotes: (v: string) => void;
  isPolishingMenu: boolean;
  polishMenuWithAI: (slotId?: MealSlotId) => Promise<void>;

  todayMeals: LoggedMeal[];
  addLoggedMeal: (meal: Omit<LoggedMeal, 'id' | 'loggedAt'> & { fiberGrams?: number; items?: Array<{ food_name: string; portion_grams: number; confidence_score: number; calories: number; protein_grams: number; carbs_grams: number; fat_grams: number; fiber_grams: number }> }) => string;
  removeLoggedMeal: (id: string) => void;
  loggedSuggestedIds: Record<string, boolean>;
  markSuggestedMealLogged: (msgId: string) => void;
  waterIntakeMl: number;
  addWater: (deltaMl: number) => void;
  resetWater: () => void;
  buildDietContext: () => UserDietContext;
  getClinicalRisks: () => ClinicalRisksPayload;

  activeDietPlan: DietPlan | null;
  planCompletions: PlanCompletionsMap;
  todayCompletions: Partial<Record<MealSlotId, string>>;
  dietPlanStatus: 'idle' | 'generating' | 'error';
  dietPlanError: string | null;
  clearDietPlanError: () => void;
  regeneratingSlotId: MealSlotId | null;
  generateDietPlan: (opts?: { targetKcal?: number; styleNote?: string }) => Promise<DietPlan | null>;
  regeneratePlanSlot: (slotId: MealSlotId, styleNote?: string) => Promise<DietPlanSlot | null>;
  markSlotEaten: (slotId: MealSlotId) => void;
  unmarkSlotEaten: (slotId: MealSlotId) => void;
  pendingChatPrompt: string | null;
  setPendingChatPrompt: (prompt: string | null) => void;

  telemetry: TelemetryEntry[];
  clearTelemetry: () => void;
}

const DEFAULT_PROFILE_INPUT: BMRCalculationRequest = {
  weight_kg: 76,
  height_cm: 178,
  age: 24,
  gender: 'male',
  does_sports: true,
  sports_days_per_week: 3,
  activity_level: 'moderate',
  activity_factor: 1.55,
  goal: 'weight_loss',
  calculation_basis: 'current',
  has_diabetes: false,
  has_cholesterol: false,
  has_hypertension: false,
  has_b12_deficiency: false,
  has_iron_deficiency: false,
  has_magnesium_deficiency: false,
};

const INITIAL_MEALS: LoggedMeal[] = [
  {
    id: 'seed-1',
    name: 'Yulaflı Omlet & Lor Peyniri',
    mealType: 'breakfast',
    portionGrams: 220,
    calories: 380,
    proteinGrams: 28,
    carbsGrams: 34,
    fatGrams: 13,
    loggedAt: '09:15',
  },
  {
    id: 'seed-2',
    name: 'Izgara Tavuk Göğsü & Kinoa Salatası',
    mealType: 'lunch',
    portionGrams: 330,
    calories: 482,
    proteinGrams: 54,
    carbsGrams: 32,
    fatGrams: 14,
    loggedAt: '13:20',
  },
];

function normalizeMealType(raw?: string): LoggedMeal['mealType'] {
  if (raw === 'breakfast' || raw === 'lunch' || raw === 'dinner' || raw === 'snack') {
    return raw;
  }
  return 'snack';
}

function formatLoggedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function mapMealLogRead(meal: MealLogRead): LoggedMeal {
  return {
    id: `db-${meal.id}`,
    backendId: meal.id,
    name: meal.name,
    mealType: normalizeMealType(meal.meal_type),
    portionGrams: Math.round(meal.portion_grams),
    calories: Math.round(meal.total_calories),
    proteinGrams: Math.round(meal.total_protein_g),
    carbsGrams: Math.round(meal.total_carbs_g),
    fatGrams: Math.round(meal.total_fat_g),
    loggedAt: formatLoggedTime(meal.logged_at),
  };
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('dietai_dark_mode');
    return saved ? saved === 'true' : true;
  });
  const [phoneFrame, setPhoneFrame] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [apiBaseUrlState, setApiBaseUrlState] = useState<string>(getApiBaseUrl());

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [user, setUser] = useState<UserRead | null>(null);
  const [savedProfile, setSavedProfile] = useState<ProfileRead | null>(null);

  const [fullName, setFullName] = useState<string>('Ali Eren Özer');
  const [profileInput, setProfileInput] = useState<BMRCalculationRequest>(DEFAULT_PROFILE_INPUT);
  const [clinicalResult, setClinicalResult] = useState<BMRCalculationResponse | null>(null);
  const [loggedSuggestedIds, setLoggedSuggestedIds] = useState<Record<string, boolean>>({});

  const [foodsCatalog, setFoodsCatalog] = useState<FoodsCatalogResponse | null>(null);
  const [exchangeCounts, setExchangeCounts] = useState<Record<string, number>>({
    milk_yy: 2,
    bread: 6.5,
    meat: 3.5,
    egg_cheese: 2,
    vegetable: 3,
    fruit: 3.5,
    fat: 4,
    oil_seed: 0.5,
  });
  const [exchangeResult, setExchangeResult] = useState<ExchangeCalculationResponse | null>(null);
  const [mealDistribution, setMealDistribution] = useState<MealDistributionResponse | null>(null);
  const [polishedMeals, setPolishedMeals] = useState<Record<string, string[]>>({});
  const [polishedNotes, setPolishedNotes] = useState<string>('');
  const [isPolishingMenu, setIsPolishingMenu] = useState<boolean>(false);

  const [todayMeals, setTodayMeals] = useState<LoggedMeal[]>(INITIAL_MEALS);
  const todayMealsRef = useRef<LoggedMeal[]>(todayMeals);
  todayMealsRef.current = todayMeals;
  const [waterIntakeMl, setWaterIntakeMl] = useState<number>(1500);
  const [telemetry, setTelemetry] = useState<TelemetryEntry[]>([]);

  const [activeDietPlan, setActiveDietPlan] = useState<DietPlan | null>(loadStoredPlan);
  const activeDietPlanRef = useRef<DietPlan | null>(activeDietPlan);
  activeDietPlanRef.current = activeDietPlan;

  const [planCompletions, setPlanCompletions] = useState<PlanCompletionsMap>(loadStoredCompletions);
  const planCompletionsRef = useRef<PlanCompletionsMap>(planCompletions);
  planCompletionsRef.current = planCompletions;

  const [dietPlanStatus, setDietPlanStatus] = useState<'idle' | 'generating' | 'error'>('idle');
  const [dietPlanError, setDietPlanError] = useState<string | null>(null);
  const [regeneratingSlotId, setRegeneratingSlotId] = useState<MealSlotId | null>(null);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (activeDietPlan) {
        localStorage.setItem(STORAGE_ACTIVE_PLAN, JSON.stringify(activeDietPlan));
      } else {
        localStorage.removeItem(STORAGE_ACTIVE_PLAN);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [activeDietPlan]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLAN_COMPLETIONS, JSON.stringify(planCompletions));
    } catch {
      // Ignore storage quota errors
    }
  }, [planCompletions]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    localStorage.setItem('dietai_dark_mode', String(isDarkMode));
  }, [isDarkMode]);

  useEffect(() => {
    setTelemetryListener((entry) => {
      setTelemetry((prev) => [entry, ...prev].slice(0, 50));
    });
    return () => setTelemetryListener(null);
  }, []);

  const getClinicalRisks = useCallback(
    (): ClinicalRisksPayload => ({
      diabetes: Boolean(profileInput.has_diabetes),
      cholesterol: Boolean(profileInput.has_cholesterol),
      hypertension: Boolean(profileInput.has_hypertension),
      b12: Boolean(profileInput.has_b12_deficiency),
      iron: Boolean(profileInput.has_iron_deficiency),
      magnesium: Boolean(profileInput.has_magnesium_deficiency),
    }),
    [profileInput]
  );

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth(h);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Backend çevrimdışı');
    }
  }, []);

  const recalculateClinical = useCallback(
    async (override?: BMRCalculationRequest) => {
      const payload = override ?? profileInput;
      try {
        const res = await api.calculateBmr(payload);
        setClinicalResult(res);
        return res;
      } catch {
        return null;
      }
    },
    [profileInput]
  );

  const recalculateExchanges = useCallback(
    async (counts?: Record<string, number>, targetOverride?: number) => {
      const activeCounts = counts ?? exchangeCounts;
      const target = targetOverride ?? clinicalResult?.target_calories ?? 1800;
      try {
        const res = await api.calculateExchanges({
          exchange_counts: activeCounts,
          clinical_risks: getClinicalRisks(),
          target_kcal: target,
        });
        setExchangeResult(res);
        return res;
      } catch {
        return null;
      }
    },
    [exchangeCounts, clinicalResult, getClinicalRisks]
  );

  const runAutoDistribute = useCallback(
    async (counts?: Record<string, number>) => {
      const activeCounts = counts ?? exchangeCounts;
      try {
        const res = await api.distributeMeals({
          exchange_counts: activeCounts,
          auto_distribute: true,
        });
        setMealDistribution(res);
        return res;
      } catch {
        return null;
      }
    },
    [exchangeCounts]
  );

  const updateMatrixCell = useCallback(
    async (slotId: MealSlotId, foodId: string, value: number) => {
      const currentMatrix = mealDistribution?.meal_matrix ?? {
        breakfast: {},
        snack1: {},
        lunch: {},
        snack2: {},
        dinner: {},
        snack3: {},
      };
      const nextMatrix: Record<string, Record<string, number>> = {
        ...currentMatrix,
        [slotId]: {
          ...(currentMatrix[slotId] ?? {}),
          [foodId]: Math.max(0, value),
        },
      };
      try {
        const res = await api.distributeMeals({
          exchange_counts: exchangeCounts,
          meal_matrix: nextMatrix,
          auto_distribute: false,
        });
        setMealDistribution(res);
      } catch {
        // telemetry logs error
      }
    },
    [mealDistribution, exchangeCounts]
  );

  const polishMenuWithAI = useCallback(
    async (slotId?: MealSlotId) => {
      let matrix = mealDistribution?.meal_matrix;
      if (!matrix) {
        const dist = await runAutoDistribute();
        matrix = dist?.meal_matrix;
      }
      if (!matrix) return;
      setIsPolishingMenu(true);
      try {
        const res = await api.polishMenu({
          meal_matrix: matrix,
          slot_id: slotId,
          target_kcal: clinicalResult?.target_calories,
          gender: profileInput.gender,
          age: profileInput.age,
          clinical_risks: getClinicalRisks() as unknown as Record<string, boolean>,
        });
        if (slotId) {
          setPolishedMeals((prev) => ({ ...prev, [slotId]: res.meals[slotId] ?? [] }));
        } else {
          setPolishedMeals(res.meals);
          if (res.suggested_notes) setPolishedNotes(res.suggested_notes);
        }
      } catch (err) {
        console.warn('polishMenuWithAI failed:', err);
      } finally {
        setIsPolishingMenu(false);
      }
    },
    [mealDistribution, runAutoDistribute, clinicalResult, profileInput, getClinicalRisks]
  );

  const refreshAccount = useCallback(async () => {
    if (!getAccessToken()) {
      setUser(null);
      setSavedProfile(null);
      return;
    }
    try {
      const me = await api.me();
      setUser(me);
      try {
        const prof = await api.getMyProfile();
        setSavedProfile(prof);
        if (prof.full_name) setFullName(prof.full_name);
        const syncedInput: BMRCalculationRequest = {
          weight_kg: prof.weight_kg,
          height_cm: prof.height_cm,
          age: prof.age,
          gender: prof.gender,
          does_sports: prof.does_sports,
          sports_days_per_week: prof.sports_days_per_week,
          activity_level: prof.activity_level as BMRCalculationRequest['activity_level'],
          activity_factor: prof.activity_factor,
          goal: prof.goal,
          calculation_basis: prof.calculation_basis,
          has_diabetes: prof.has_diabetes,
          has_cholesterol: prof.has_cholesterol,
          has_hypertension: prof.has_hypertension,
          has_b12_deficiency: prof.has_b12_deficiency,
          has_iron_deficiency: prof.has_iron_deficiency,
          has_magnesium_deficiency: prof.has_magnesium_deficiency,
        };
        setProfileInput(syncedInput);
        await recalculateClinical(syncedInput);
      } catch {
        setSavedProfile(null);
      }
      try {
        const today = await api.getTodayMeals();
        if (today.meals.length > 0) {
          setTodayMeals(today.meals.map(mapMealLogRead));
        } else {
          setTodayMeals([]);
        }
      } catch {
        // Offline or meal sync unavailable — keep local meals intact
      }
      try {
        const serverPlan = await api.getActiveDietPlan();
        if (serverPlan) {
          setActiveDietPlan(serverPlan);
        }
      } catch {
        // Offline or server unavailable — keep locally cached plan if any
      }
    } catch {
      clearTokens();
      setUser(null);
      setSavedProfile(null);
    }
  }, [recalculateClinical]);

  const generateDietPlan = useCallback(
    async (opts?: { targetKcal?: number; styleNote?: string }): Promise<DietPlan | null> => {
      setDietPlanStatus('generating');
      setDietPlanError(null);
      try {
        const targetKcal = Math.round(
          opts?.targetKcal ?? clinicalResult?.target_calories ?? savedProfile?.target_calories ?? 2000
        );
        const plan = await api.generateDietPlan({
          target_kcal: targetKcal,
          style_note: opts?.styleNote?.trim() || undefined,
          gender: profileInput.gender,
          age: profileInput.age,
          clinical_risks: getClinicalRisks() as unknown as Record<string, boolean>,
        });
        setActiveDietPlan(plan);
        setDietPlanStatus('idle');
        const todayKey = getTodayDateKey();
        setPlanCompletions((prev) => {
          if (!prev[todayKey]) return prev;
          const next = { ...prev };
          delete next[todayKey];
          return next;
        });
        return plan;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Günlük diyet planı oluşturulamadı.';
        setDietPlanStatus('error');
        setDietPlanError(msg);
        return null;
      }
    },
    [clinicalResult, savedProfile, profileInput, getClinicalRisks]
  );

  const regeneratePlanSlot = useCallback(
    async (slotId: MealSlotId, styleNote?: string): Promise<DietPlanSlot | null> => {
      const currentPlan = activeDietPlanRef.current;
      if (!currentPlan) return null;
      setRegeneratingSlotId(slotId);
      setDietPlanError(null);
      try {
        const updatedSlot = await api.regenerateDietPlanSlot({
          plan: currentPlan,
          slot_id: slotId,
          style_note: styleNote?.trim() || currentPlan.style_note || undefined,
        });
        setActiveDietPlan((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            slots: prev.slots.map((s) => (s.slot_id === slotId ? updatedSlot : s)),
          };
        });
        return updatedSlot;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Öğün alternatifi üretilemedi.';
        setDietPlanError(msg);
        return null;
      } finally {
        setRegeneratingSlotId(null);
      }
    },
    []
  );

  const saveProfileToDb = useCallback(async () => {
    if (!user) return null;
    const prof = await api.updateMyProfile({ ...profileInput, full_name: fullName || undefined });
    setSavedProfile(prof);
    const me = await api.me();
    setUser(me);
    await recalculateClinical(profileInput);
    if (!activeDietPlanRef.current) {
      void generateDietPlan({ targetKcal: prof.target_calories });
    }
    return prof;
  }, [user, profileInput, fullName, recalculateClinical, generateDietPlan]);

  // Initial bootstrap: health + foods catalog + initial clinical & exchange calculations + auth
  useEffect(() => {
    (async () => {
      await refreshHealth();
      try {
        const catalog = await api.getFoodsCatalog();
        setFoodsCatalog(catalog);
      } catch {
        // backend may be offline
      }
      await recalculateClinical(DEFAULT_PROFILE_INPUT);
      await recalculateExchanges();
      await runAutoDistribute();
      await refreshAccount();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addLoggedMeal = useCallback(
    (
      meal: Omit<LoggedMeal, 'id' | 'loggedAt'> & {
        fiberGrams?: number;
        items?: Array<{
          food_name: string;
          portion_grams: number;
          confidence_score: number;
          calories: number;
          protein_grams: number;
          carbs_grams: number;
          fat_grams: number;
          fiber_grams: number;
        }>;
      }
    ) => {
      const now = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      const localId = `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const optimistic: LoggedMeal = { ...meal, id: localId, loggedAt: now };

      setTodayMeals((prev) => {
        const base = user ? prev.filter((m) => !m.id.startsWith('seed-')) : prev;
        return [optimistic, ...base];
      });

      if (user && getAccessToken()) {
        void api
          .createMealLog({
            name: meal.name,
            meal_type: meal.mealType,
            portion_grams: meal.portionGrams,
            calories: meal.calories,
            protein_grams: meal.proteinGrams,
            carbs_grams: meal.carbsGrams,
            fat_grams: meal.fatGrams,
            fiber_grams: meal.fiberGrams ?? 0,
            items: meal.items,
          })
          .then((saved) => {
            setTodayMeals((prev) =>
              prev.map((m) =>
                m.id === localId
                  ? { ...m, backendId: saved.id, loggedAt: formatLoggedTime(saved.logged_at) }
                  : m
              )
            );
          })
          .catch(() => {
            // Guest/offline resilience: keep optimistic local meal
          });
      }
      return localId;
    },
    [user]
  );

  const removeLoggedMeal = useCallback(
    (id: string) => {
      const target = todayMealsRef.current.find((m) => m.id === id);
      setTodayMeals((prev) => prev.filter((m) => m.id !== id));

      const todayKey = getTodayDateKey();
      const todayMap = planCompletionsRef.current[todayKey];
      if (todayMap) {
        const matchedSlot = (Object.keys(todayMap) as MealSlotId[]).find(
          (slotId) => todayMap[slotId] === id
        );
        if (matchedSlot) {
          setPlanCompletions((prev) => {
            const current = { ...(prev[todayKey] ?? {}) };
            delete current[matchedSlot];
            return { ...prev, [todayKey]: current };
          });
        }
      }

      if (target?.backendId !== undefined && user && getAccessToken()) {
        void api.deleteMealLog(target.backendId).catch(() => {
          // Offline or already deleted — never break local state
        });
      }
    },
    [user]
  );

  const markSlotEaten = useCallback(
    (slotId: MealSlotId) => {
      const plan = activeDietPlanRef.current;
      if (!plan) return;
      const slot = plan.slots.find((s) => s.slot_id === slotId);
      if (!slot) return;

      const todayKey = getTodayDateKey();
      if (planCompletionsRef.current[todayKey]?.[slotId]) return;

      const totalPortions = slot.exchanges.reduce((sum, ex) => sum + ex.portions, 0);
      const estimatedGrams = Math.max(100, Math.round(totalPortions * 65 || slot.target_kcal * 0.6));

      const mealId = addLoggedMeal({
        name: buildSlotMealName(slot),
        mealType: SLOT_MEAL_TYPE[slotId],
        portionGrams: estimatedGrams,
        calories: Math.round(slot.target_kcal),
        proteinGrams: Math.round(slot.protein_g),
        carbsGrams: Math.round(slot.carbs_g),
        fatGrams: Math.round(slot.fat_g),
      });

      setPlanCompletions((prev) => ({
        ...prev,
        [todayKey]: {
          ...(prev[todayKey] ?? {}),
          [slotId]: mealId,
        },
      }));
    },
    [addLoggedMeal]
  );

  const unmarkSlotEaten = useCallback(
    (slotId: MealSlotId) => {
      const todayKey = getTodayDateKey();
      const mealId = planCompletionsRef.current[todayKey]?.[slotId];
      if (mealId) {
        removeLoggedMeal(mealId);
      }
      setPlanCompletions((prev) => {
        const current = { ...(prev[todayKey] ?? {}) };
        delete current[slotId];
        return { ...prev, [todayKey]: current };
      });
    },
    [removeLoggedMeal]
  );

  const todayKey = getTodayDateKey();
  const todayCompletions = planCompletions[todayKey] ?? {};

  const buildDietContext = useCallback((): UserDietContext => {
    const consumedCalories = Math.round(todayMeals.reduce((acc, m) => acc + m.calories, 0));
    const consumedProtein = Math.round(todayMeals.reduce((acc, m) => acc + m.proteinGrams, 0));
    const consumedCarbs = Math.round(todayMeals.reduce((acc, m) => acc + m.carbsGrams, 0));
    const consumedFat = Math.round(todayMeals.reduce((acc, m) => acc + m.fatGrams, 0));

    const targetCalories = Math.round(
      activeDietPlan?.target_kcal ?? clinicalResult?.target_calories ?? 2000
    );
    const currentDayCompletions = planCompletions[getTodayDateKey()] ?? {};

    return {
      targetCalories,
      consumedCalories,
      remainingCalories: Math.max(0, targetCalories - consumedCalories),
      consumedProtein,
      targetProtein: Math.round(clinicalResult?.recommended_protein_g ?? 150),
      consumedCarbs,
      targetCarbs: Math.round(clinicalResult?.recommended_carbs_g ?? 200),
      consumedFat,
      targetFat: Math.round(clinicalResult?.recommended_fat_g ?? 65),
      waterIntakeMl,
      waterGoalMl: clinicalResult?.recommended_water_ml ?? 2500,
      goal: profileInput.goal ?? 'maintenance',
      currentWeightKg: profileInput.weight_kg,
      targetWeightKg: clinicalResult?.ideal_weight_kg,
      bmr: Math.round(clinicalResult?.bmr ?? 1750),
      recentMealNames: todayMeals.slice(0, 5).map((m) => m.name),
      activePlan: activeDietPlan
        ? {
            title: activeDietPlan.title,
            targetKcal: Math.round(activeDietPlan.target_kcal),
            slots: activeDietPlan.slots.map((s) => ({
              slotId: s.slot_id,
              label: s.label,
              time: s.time,
              instructions: s.instructions,
              targetKcal: Math.round(s.target_kcal),
              done: Boolean(currentDayCompletions[s.slot_id]),
            })),
          }
        : undefined,
    };
  }, [todayMeals, clinicalResult, waterIntakeMl, profileInput, activeDietPlan, planCompletions]);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        isDarkMode,
        toggleDarkMode: () => setIsDarkMode((d) => !d),
        phoneFrame,
        togglePhoneFrame: () => setPhoneFrame((p) => !p),
        inspectorOpen,
        setInspectorOpen,
        apiBaseUrl: apiBaseUrlState,
        updateApiBaseUrl: (url) => {
          setApiBaseUrl(url);
          setApiBaseUrlState(getApiBaseUrl());
        },
        health,
        healthError,
        refreshHealth,
        user,
        savedProfile,
        setAuthSession: (u) => {
          setUser(u);
          void refreshAccount();
        },
        logout: () => {
          clearTokens();
          setUser(null);
          setSavedProfile(null);
          setTodayMeals(INITIAL_MEALS);
          setActiveDietPlan(null);
          setPlanCompletions({});
          setDietPlanError(null);
          setDietPlanStatus('idle');
        },
        refreshAccount,
        fullName,
        setFullName,
        profileInput,
        setProfileInput,
        clinicalResult,
        recalculateClinical,
        saveProfileToDb,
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
        setPolishedNotes,
        isPolishingMenu,
        polishMenuWithAI,
        todayMeals,
        addLoggedMeal,
        removeLoggedMeal,
        waterIntakeMl,
        addWater: (delta) => setWaterIntakeMl((w) => Math.max(0, w + delta)),
        resetWater: () => setWaterIntakeMl(0),
        buildDietContext,
        getClinicalRisks,
        activeDietPlan,
        planCompletions,
        todayCompletions,
        dietPlanStatus,
        dietPlanError,
        clearDietPlanError: () => setDietPlanError(null),
        regeneratingSlotId,
        generateDietPlan,
        regeneratePlanSlot,
        markSlotEaten,
        unmarkSlotEaten,
        pendingChatPrompt,
        setPendingChatPrompt,
        telemetry,
        clearTelemetry: () => setTelemetry([]),
        loggedSuggestedIds,
        markSuggestedMealLogged: (msgId: string) =>
          setLoggedSuggestedIds((prev) => ({ ...prev, [msgId]: true })),
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
