import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  UserProfile,
  LoggedMealItem,
  PendingMealAnalysis,
  RecognitionResponse,
  CustomRecipe,
  WeeklyWeightEntry,
  ChatMessage,
  DailyAnalyticsRecord,
  DayPlan,
  MealRecipe,
  MealType,
  DietPlan,
  DietPlanSlotId,
  PlanIntensity,
  PlanProteinLevel,
  PlanSwapAction,
  SystemHealthStatus,
} from '../types';
import { apiService, normalizeApiBaseUrl } from '../services/api';
import { computeAutoTargetKcal, SLOT_TO_MEAL_TYPE } from '../utils/dietPlanEngine';
import {
  DEFAULT_USER_PROFILE,
  INITIAL_TODAY_MEALS,
  INITIAL_CUSTOM_RECIPES,
  INITIAL_WEEKLY_WEIGHT_LOGS,
} from '../constants/mockData';
import {
  getLocalIsoDate,
  parseLocalIsoDate,
  formatTurkishWeekdayShort,
  formatTurkishShortDate,
  overlayCurrentWeekDatesOnPlan,
  isPlanDatesOutOfSync,
  refreshSeedWeightLogs,
} from '../utils/dateUtils';

export interface DailySummary {
  totalCalories: number;
  remainingCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalFiber: number;
  totalSugar: number;
  totalSodium: number;
  calorieProgressPercent: number;
  waterProgressPercent: number;
  healthScore: number;
  healthScoreLabel: string;
}

interface DietStoreState {
  userProfile: UserProfile;
  todayMeals: LoggedMealItem[];
  waterIntakeMl: number;
  streakDays: number;
  pendingAnalysis: PendingMealAnalysis;
  customRecipes: CustomRecipe[];
  weeklyWeightLogs: WeeklyWeightEntry[];
  useMockData: boolean;
  isDarkMode: boolean;
  hasHydrated: boolean;
  hasCompletedOnboarding: boolean;
  lastActiveDate: string;
  chatMessages: ChatMessage[];
  dailyHistory: Record<string, DailyAnalyticsRecord>;
  customWeekPlan: DayPlan[] | null;

  // Daily Clinical Diet Plan state
  activeDietPlan: DietPlan | null;
  dietPlanStatus: 'idle' | 'generating' | 'error';
  regeneratingSlotId: DietPlanSlotId | null;
  planCompletions: Record<string, Partial<Record<DietPlanSlotId, string>>>;
  pendingChatPrompt: string | null;
  preferredPlanIntensity: PlanIntensity;
  preferredPlanProteinLevel: PlanProteinLevel;

  // Server & Auth Runtime Diagnostics
  customApiBaseUrl: string | null;
  systemHealth: SystemHealthStatus | null;
  isCheckingHealth: boolean;
  authRevision: number;

  // Actions
  addMeal: (meal: Omit<LoggedMealItem, 'id' | 'loggedAt'>) => LoggedMealItem;
  updateMeal: (id: string, updatedFields: Partial<LoggedMealItem>) => void;
  removeMeal: (id: string) => void;
  setTodayMeals: (meals: LoggedMealItem[]) => void;
  addWater: (amountMl?: number) => void;
  resetWater: () => void;
  updateProfile: (profile: Partial<UserProfile>) => void;
  setUseMockData: (enabled: boolean) => void;
  resetDay: () => void;
  toggleDarkMode: () => void;
  setDarkMode: (enabled: boolean) => void;
  setHasHydrated: (state: boolean) => void;
  setHasCompletedOnboarding: (completed: boolean) => void;
  startFreshUserSession: (opts?: { preserveDietPlan?: boolean }) => void;
  checkAndRollOverDay: () => void;
  addChatMessage: (message: ChatMessage) => void;
  updateChatMessage: (id: string, patch: Partial<ChatMessage>) => void;
  setChatMessages: (messages: ChatMessage[]) => void;
  clearChatMessages: () => void;
  setCustomWeekPlan: (plan: DayPlan[]) => void;
  updateDayMeal: (dayIndex: number, mealType: MealType, meal: MealRecipe) => void;

  // Daily Clinical Diet Plan actions
  generateDietPlan: (opts?: {
    targetKcal?: number;
    intensity?: PlanIntensity;
    proteinLevel?: PlanProteinLevel;
    styleNote?: string;
  }) => Promise<void>;
  regeneratePlanSlot: (slotId: DietPlanSlotId, styleNote?: string) => Promise<void>;
  markSlotEaten: (slotId: DietPlanSlotId) => void;
  unmarkSlotEaten: (slotId: DietPlanSlotId) => void;
  linkMealToPlanSlot: (slotId: DietPlanSlotId, mealId: string) => void;
  applyChatPlanSwap: (swap: PlanSwapAction, messageId?: string) => Promise<boolean>;
  markSuggestedMealAdded: (messageId: string) => void;
  setPendingChatPrompt: (p: string | null) => void;
  syncActiveDietPlan: () => Promise<void>;

  // Server & Auth Runtime actions
  setCustomApiBaseUrl: (url: string | null) => void;
  refreshSystemHealth: (overrideUrl?: string) => Promise<SystemHealthStatus>;
  bumpAuthRevision: () => void;

  // Phase 3 & 4 Actions (Cal AI Background Analysis, Waistline Recipes, Weight Logs)
  startBackgroundAnalysis: (
    imageUri: string,
    analysisPromise: Promise<RecognitionResponse | void>
  ) => void;
  clearPendingAnalysis: () => void;
  addCustomRecipe: (recipe: Omit<CustomRecipe, 'id'>) => void;
  removeCustomRecipe: (id: string) => void;
  addWeeklyWeightLog: (newWeightKg: number) => void;
  markWeeklyLogCalibrated: (logId: string, newTargetCalories: number) => void;

  // Computed helper
  getDailySummary: () => DailySummary;
}

const INITIAL_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    content:
      'Merhaba! 👋 Ben DietAI yapay zekâ beslenme danışmanınızım.\n\nGünlük hedefleriniz doğrultusunda tabağınızı analiz edebilir, ara öğün önerileri sunabilir veya makro dengenizi optimize edebilirim. Bugün size nasıl yardımcı olabilirim?',
    timestamp: '09:00',
  },
];

let latestDietPlanRequestSeq = 0;

export const useDietStore = create<DietStoreState>()(
  persist(
    (set, get) => ({
      userProfile: DEFAULT_USER_PROFILE,
      todayMeals: INITIAL_TODAY_MEALS,
      waterIntakeMl: 1250,
      streakDays: 5,
      pendingAnalysis: { status: 'idle' },
      customRecipes: INITIAL_CUSTOM_RECIPES,
      weeklyWeightLogs: INITIAL_WEEKLY_WEIGHT_LOGS,
      // Mock is opt-in only: via .env flag or the Profile toggle.
      useMockData: process.env.EXPO_PUBLIC_USE_MOCK_DATA === 'true',
      isDarkMode: false,
      hasHydrated: false,
      hasCompletedOnboarding: false,
      lastActiveDate: getLocalIsoDate(),
      chatMessages: INITIAL_CHAT_MESSAGES,
      dailyHistory: {},
      customWeekPlan: null,
      activeDietPlan: null,
      dietPlanStatus: 'idle',
      regeneratingSlotId: null,
      planCompletions: {},
      pendingChatPrompt: null,
      preferredPlanIntensity: 'moderate',
      preferredPlanProteinLevel: 'standard',
      customApiBaseUrl: null,
      systemHealth: null,
      isCheckingHealth: false,
      authRevision: 0,

      toggleDarkMode: () => set((state) => ({ isDarkMode: !state.isDarkMode })),
      setDarkMode: (enabled) => set({ isDarkMode: enabled }),
      setHasHydrated: (state) => set({ hasHydrated: state }),
      setHasCompletedOnboarding: (completed) => set({ hasCompletedOnboarding: completed }),
      // Clears fabricated demo intake data so a genuinely onboarded user starts clean
      startFreshUserSession: (opts) => {
        const todayDate = getLocalIsoDate();
        set((state) => ({
          todayMeals: [],
          waterIntakeMl: 0,
          streakDays: 1,
          chatMessages: INITIAL_CHAT_MESSAGES,
          customRecipes: [],
          weeklyWeightLogs: [],
          dailyHistory: {},
          customWeekPlan: null,
          activeDietPlan: opts?.preserveDietPlan ? state.activeDietPlan : null,
          dietPlanStatus: opts?.preserveDietPlan ? state.dietPlanStatus : 'idle',
          planCompletions: {},
          pendingChatPrompt: null,
          lastActiveDate: todayDate,
        }));
      },
      setCustomWeekPlan: (plan) =>
        set({
          customWeekPlan: overlayCurrentWeekDatesOnPlan(plan),
        }),
      updateDayMeal: (dayIndex, mealType, meal) =>
        set((state) => {
          if (!state.customWeekPlan) return state;
          const updated = overlayCurrentWeekDatesOnPlan([...state.customWeekPlan]);
          if (updated[dayIndex]) {
            updated[dayIndex] = {
              ...updated[dayIndex],
              [mealType]: meal,
            };
          }
          return { customWeekPlan: updated };
        }),

      checkAndRollOverDay: () => {
        const now = new Date();
        const todayDate = getLocalIsoDate(now);
        const {
          lastActiveDate,
          todayMeals,
          streakDays,
          dailyHistory,
          waterIntakeMl,
          userProfile,
          customWeekPlan,
          weeklyWeightLogs,
        } = get();

        const nextCustomWeekPlan =
          customWeekPlan && customWeekPlan.length === 7 && isPlanDatesOutOfSync(customWeekPlan, now)
            ? overlayCurrentWeekDatesOnPlan(customWeekPlan, now)
            : undefined;

        const seedRefresh = refreshSeedWeightLogs(weeklyWeightLogs, now);

        // If app rolls over to a new calendar date, archive yesterday's summary and clear today's active meal and water trackers
        if (lastActiveDate && lastActiveDate !== todayDate) {
          const summary = get().getDailySummary();
          const prevDateObj = parseLocalIsoDate(lastActiveDate);
          const prevDayRecord: DailyAnalyticsRecord = {
            date: lastActiveDate,
            dayLabel: formatTurkishWeekdayShort(prevDateObj),
            calories: summary.totalCalories,
            targetCalories: userProfile.targetCalories || 2100,
            proteinGrams: summary.totalProtein,
            carbsGrams: summary.totalCarbs,
            fatGrams: summary.totalFat,
            waterMl: waterIntakeMl,
            waterGoalMl: userProfile.waterGoalMl || 2500,
            weightKg: userProfile.weightKg || 76,
          };

          const updatedHistory = {
            ...dailyHistory,
            [lastActiveDate]: prevDayRecord,
          };

          // Accurate calendar-based streak calculation
          let daysDiff = 1;
          try {
            const d1 = parseLocalIsoDate(lastActiveDate);
            const d2 = parseLocalIsoDate(todayDate);
            const diffMs = Math.abs(d2.getTime() - d1.getTime());
            daysDiff = Math.round(diffMs / (1000 * 60 * 60 * 24));
          } catch {
            daysDiff = 1;
          }

          // Streak only continues if user logged meals yesterday (daysDiff === 1); otherwise resets
          const nextStreak = daysDiff === 1 && todayMeals.length > 0 ? streakDays + 1 : 1;

          set({
            dailyHistory: updatedHistory,
            todayMeals: [],
            waterIntakeMl: 0,
            streakDays: nextStreak,
            lastActiveDate: todayDate,
            ...(nextCustomWeekPlan ? { customWeekPlan: nextCustomWeekPlan } : {}),
            ...(seedRefresh.changed ? { weeklyWeightLogs: seedRefresh.logs } : {}),
          });
        } else {
          const patch: Partial<DietStoreState> = {};
          if (!lastActiveDate) {
            patch.lastActiveDate = todayDate;
          }
          if (nextCustomWeekPlan) {
            patch.customWeekPlan = nextCustomWeekPlan;
          }
          if (seedRefresh.changed) {
            patch.weeklyWeightLogs = seedRefresh.logs;
          }
          if (Object.keys(patch).length > 0) {
            set(patch);
          }
        }
      },

      addChatMessage: (message) =>
        set((state) => ({
          chatMessages: [...state.chatMessages, message],
        })),

      updateChatMessage: (id, patch) =>
        set((state) => ({
          chatMessages: state.chatMessages.map((msg) =>
            msg.id === id ? { ...msg, ...patch } : msg
          ),
        })),

      setChatMessages: (messages) =>
        set({
          chatMessages: messages.length > 0 ? messages : INITIAL_CHAT_MESSAGES,
        }),

      clearChatMessages: () => {
        apiService.resetChatSession();
        set({
          chatMessages: INITIAL_CHAT_MESSAGES,
        });
      },

      addMeal: (newMeal) => {
        get().checkAndRollOverDay();

        const timeNow = new Intl.DateTimeFormat('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date());

        // Estimate micronutrients if not explicitly provided
        const estimatedFiber =
          newMeal.fiberGrams !== undefined
            ? newMeal.fiberGrams
            : Math.round((newMeal.carbsGrams || 0) * 0.14 * 10) / 10;
        const estimatedSugar =
          newMeal.sugarGrams !== undefined
            ? newMeal.sugarGrams
            : Math.round((newMeal.carbsGrams || 0) * 0.11 * 10) / 10;
        const estimatedSodium =
          newMeal.sodiumMg !== undefined
            ? newMeal.sodiumMg
            : Math.round((newMeal.calories || 100) * 1.1);

        const createdItem: LoggedMealItem = {
          ...newMeal,
          fiberGrams: estimatedFiber,
          sugarGrams: estimatedSugar,
          sodiumMg: estimatedSodium,
          id: `meal-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          loggedAt: timeNow,
        };

        set((state) => ({
          todayMeals: [createdItem, ...state.todayMeals],
        }));
        return createdItem;
      },

      updateMeal: (id, updatedFields) => {
        set((state) => ({
          todayMeals: state.todayMeals.map((m) =>
            m.id === id ? { ...m, ...updatedFields } : m
          ),
        }));
      },

      removeMeal: (id) => {
        set((state) => {
          const todayKey = getLocalIsoDate();
          const todayMap = state.planCompletions?.[todayKey];
          let nextPlanCompletions = state.planCompletions || {};
          if (todayMap) {
            const matchedEntry = (Object.entries(todayMap) as [DietPlanSlotId, string | undefined][]).find(
              ([, mealId]) => mealId === id
            );
            if (matchedEntry) {
              const updatedDay = { ...todayMap };
              delete updatedDay[matchedEntry[0]];
              nextPlanCompletions = {
                ...nextPlanCompletions,
                [todayKey]: updatedDay,
              };
            }
          }
          return {
            todayMeals: state.todayMeals.filter((m) => m.id !== id),
            planCompletions: nextPlanCompletions,
          };
        });
      },

      setTodayMeals: (meals) => {
        set({ todayMeals: meals });
      },

      addWater: (amountMl = 250) => {
        get().checkAndRollOverDay();

        set((state) => ({
          waterIntakeMl: Math.max(0, state.waterIntakeMl + amountMl),
        }));
      },

      resetWater: () => {
        set({ waterIntakeMl: 0 });
      },

      updateProfile: (updatedFields) => {
        set((state) => ({
          userProfile: { ...state.userProfile, ...updatedFields },
        }));
      },

      setUseMockData: (enabled) => {
        set({ useMockData: enabled });
      },

      resetDay: () => {
        const todayDate = getLocalIsoDate();
        set((state) => {
          const nextCompletions = { ...(state.planCompletions || {}) };
          delete nextCompletions[todayDate];
          return {
            todayMeals: [],
            waterIntakeMl: 0,
            lastActiveDate: todayDate,
            planCompletions: nextCompletions,
          };
        });
      },

      setPendingChatPrompt: (p) => {
        set({ pendingChatPrompt: p });
      },

      setCustomApiBaseUrl: (url) => {
        const cleaned =
          typeof url === 'string' && url.trim().length > 0
            ? normalizeApiBaseUrl(url.trim())
            : null;
        apiService.resetChatSession();
        set({
          customApiBaseUrl: cleaned || null,
          systemHealth: null,
        });
      },

      refreshSystemHealth: async (overrideUrl) => {
        set({ isCheckingHealth: true });
        try {
          const health = await apiService.checkSystemHealth(overrideUrl);
          set({
            systemHealth: health,
            isCheckingHealth: false,
          });
          return health;
        } catch (err: any) {
          const fallbackHealth: SystemHealthStatus = {
            reachable: false,
            checkedAt: new Date().toISOString(),
            latencyMs: 0,
            aiServiceReachable: false,
            llmServerReachable: false,
            hasLoadedModel: false,
            loadedModels: [],
            activeChatModel: null,
            activeVisionModel: null,
            baseApiUrl: overrideUrl ?? null,
            chatStore: null,
            aiMockFallback: false,
            errorMessage:
              err instanceof Error && err.message
                ? err.message
                : 'Sistem sağlık kontrolü başarısız oldu.',
          };
          set({
            systemHealth: fallbackHealth,
            isCheckingHealth: false,
          });
          return fallbackHealth;
        }
      },

      bumpAuthRevision: () => {
        set((state) => ({ authRevision: (state.authRevision || 0) + 1 }));
      },

      markSuggestedMealAdded: (messageId) => {
        set((state) => ({
          chatMessages: state.chatMessages.map((msg) =>
            msg.id === messageId ? { ...msg, suggestedMealAdded: true } : msg
          ),
        }));
      },

      linkMealToPlanSlot: (slotId, mealId) => {
        get().checkAndRollOverDay();
        const todayKey = getLocalIsoDate();
        set((state) => ({
          planCompletions: {
            ...(state.planCompletions || {}),
            [todayKey]: {
              ...(state.planCompletions?.[todayKey] || {}),
              [slotId]: mealId,
            },
          },
        }));
      },

      applyChatPlanSwap: async (swap, messageId) => {
        const currentPlan = get().activeDietPlan;
        const cleanInstructions = (swap.instructions || [])
          .map((line) => String(line ?? '').trim())
          .filter((line) => line.length > 0);
        if (!currentPlan || cleanInstructions.length === 0) {
          return false;
        }
        const hasSlot = currentPlan.slots.some((s) => s.slotId === swap.slotId);
        if (!hasSlot) {
          return false;
        }

        const todayKey = getLocalIsoDate();
        if (get().planCompletions?.[todayKey]?.[swap.slotId]) {
          get().unmarkSlotEaten(swap.slotId);
        }

        set((state) => {
          const nextPlan =
            state.activeDietPlan && state.activeDietPlan.id === currentPlan.id
              ? {
                  ...state.activeDietPlan,
                  slots: state.activeDietPlan.slots.map((slot) =>
                    slot.slotId === swap.slotId
                      ? { ...slot, instructions: cleanInstructions }
                      : slot
                  ),
                }
              : state.activeDietPlan;

          const nextMessages = messageId
            ? state.chatMessages.map((msg) =>
                msg.id === messageId ? { ...msg, planSwapApplied: true } : msg
              )
            : state.chatMessages;

          return {
            activeDietPlan: nextPlan,
            chatMessages: nextMessages,
          };
        });

        try {
          const patchedSlot = await apiService.patchDietPlanSlot(
            swap.slotId,
            cleanInstructions,
            currentPlan.id
          );
          if (patchedSlot) {
            set((state) => {
              if (!state.activeDietPlan || state.activeDietPlan.id !== currentPlan.id) {
                return state;
              }
              return {
                activeDietPlan: {
                  ...state.activeDietPlan,
                  slots: state.activeDietPlan.slots.map((slot) =>
                    slot.slotId === swap.slotId ? patchedSlot : slot
                  ),
                },
              };
            });
          }
        } catch {
          // Local swap already applied; backend sync is best-effort
        }

        return true;
      },

      syncActiveDietPlan: async () => {
        const state = get();
        if (state.activeDietPlan || state.useMockData || state.dietPlanStatus === 'generating') {
          return;
        }
        try {
          const remotePlan = await apiService.getActiveDietPlan();
          if (remotePlan && !get().activeDietPlan && get().dietPlanStatus !== 'generating') {
            set({ activeDietPlan: remotePlan });
          }
        } catch {
          // Non-blocking sync
        }
      },

      generateDietPlan: async (opts) => {
        const requestSeq = ++latestDietPlanRequestSeq;
        const { userProfile, preferredPlanIntensity, preferredPlanProteinLevel } = get();
        const intensity: PlanIntensity = opts?.intensity ?? preferredPlanIntensity ?? 'moderate';
        const proteinLevel: PlanProteinLevel =
          opts?.proteinLevel ?? preferredPlanProteinLevel ?? 'standard';

        set({
          dietPlanStatus: 'generating',
          preferredPlanIntensity: intensity,
          preferredPlanProteinLevel: proteinLevel,
        });

        try {
          const baseTargetKcal =
            typeof opts?.targetKcal === 'number' &&
            Number.isFinite(opts.targetKcal) &&
            opts.targetKcal > 0
              ? opts.targetKcal
              : userProfile.targetCalories && userProfile.targetCalories > 0
              ? userProfile.targetCalories
              : 2000;
          const effectiveTargetKcal = computeAutoTargetKcal(
            baseTargetKcal,
            userProfile.dietaryGoal,
            intensity,
            userProfile.gender
          );
          // Backend and offline engine apply the intensity delta to `targetKcal` when
          // intensity !== 'moderate', so pass `baseTargetKcal` for light/aggressive to avoid
          // double-applying the delta while still clamping moderate to clinical bounds.
          const requestTargetKcal =
            intensity === 'moderate' ? effectiveTargetKcal : baseTargetKcal;

          const clinicalRisks: Record<string, boolean> = {
            diabetes: Boolean(userProfile.hasDiabetes),
            cholesterol: Boolean(userProfile.hasCholesterol),
            hypertension: Boolean(userProfile.hasHypertension),
            b12: Boolean(userProfile.hasB12Deficiency),
            iron: Boolean(userProfile.hasIronDeficiency),
            magnesium: Boolean(userProfile.hasMagnesiumDeficiency),
          };
          const plan = await apiService.generateDietPlan({
            targetKcal: requestTargetKcal,
            intensity,
            proteinLevel,
            goal: userProfile.dietaryGoal,
            styleNote: opts?.styleNote,
            gender: userProfile.gender,
            age: userProfile.age,
            clinicalRisks,
          });
          if (requestSeq !== latestDietPlanRequestSeq) {
            return;
          }
          const todayKey = getLocalIsoDate();
          const backendIdsToDelete: number[] = [];
          set((state) => {
            const prevTodayMap = state.planCompletions?.[todayKey];
            const autoLoggedMealIds = new Set(
              prevTodayMap
                ? Object.values(prevTodayMap).filter((id): id is string => Boolean(id))
                : []
            );
            const remainingMeals =
              autoLoggedMealIds.size > 0
                ? state.todayMeals.filter((meal) => {
                    if (autoLoggedMealIds.has(meal.id)) {
                      if (meal.backendMealId) {
                        backendIdsToDelete.push(meal.backendMealId);
                      }
                      return false;
                    }
                    return true;
                  })
                : state.todayMeals;
            const nextCompletions = { ...(state.planCompletions || {}) };
            delete nextCompletions[todayKey];
            return {
              activeDietPlan: plan,
              dietPlanStatus: 'idle',
              todayMeals: remainingMeals,
              planCompletions: nextCompletions,
            };
          });
          for (const backendMealId of backendIdsToDelete) {
            apiService.deleteMealLog(backendMealId).catch(() => {});
          }
        } catch (err) {
          console.warn('[useDietStore] generateDietPlan failed:', err);
          if (requestSeq === latestDietPlanRequestSeq) {
            set({ dietPlanStatus: 'error' });
          }
        }
      },

      regeneratePlanSlot: async (slotId, styleNote) => {
        const currentPlan = get().activeDietPlan;
        if (!currentPlan) return;
        set({ regeneratingSlotId: slotId });
        try {
          const updatedSlot = await apiService.regenerateDietPlanSlot(
            currentPlan,
            slotId,
            styleNote
          );
          const todayKey = getLocalIsoDate();
          if (get().planCompletions?.[todayKey]?.[slotId]) {
            get().unmarkSlotEaten(slotId);
          }
          set((state) => {
            if (!state.activeDietPlan || state.activeDietPlan.id !== currentPlan.id) {
              return state;
            }
            return {
              activeDietPlan: {
                ...state.activeDietPlan,
                slots: state.activeDietPlan.slots.map((s) =>
                  s.slotId === slotId ? updatedSlot : s
                ),
              },
            };
          });
        } finally {
          set({ regeneratingSlotId: null });
        }
      },

      markSlotEaten: (slotId) => {
        get().checkAndRollOverDay();
        const { activeDietPlan, planCompletions, todayMeals } = get();
        if (!activeDietPlan) return;

        const todayKey = getLocalIsoDate();
        const existingMealId = planCompletions?.[todayKey]?.[slotId];
        if (existingMealId && todayMeals.some((m) => m.id === existingMealId)) {
          return;
        }

        const slot = activeDietPlan.slots.find((s) => s.slotId === slotId);
        if (!slot) return;

        const firstInstr = (slot.instructions[0] || '').trim();
        const shortInstr =
          firstInstr.length > 42 ? `${firstInstr.slice(0, 39)}...` : firstInstr;
        const mealName = shortInstr ? `${slot.label} • ${shortInstr}` : slot.label;
        const mealType = SLOT_TO_MEAL_TYPE[slotId];
        const estimatedPortionGrams = Math.max(60, Math.round(slot.targetKcal * 0.65));

        const createdMeal = get().addMeal({
          name: mealName,
          portionGrams: estimatedPortionGrams,
          mealType,
          calories: Math.round(slot.targetKcal),
          proteinGrams: Math.round(slot.proteinG * 10) / 10,
          carbsGrams: Math.round(slot.carbsG * 10) / 10,
          fatGrams: Math.round(slot.fatG * 10) / 10,
        });

        set((state) => ({
          planCompletions: {
            ...(state.planCompletions || {}),
            [todayKey]: {
              ...(state.planCompletions?.[todayKey] || {}),
              [slotId]: createdMeal.id,
            },
          },
        }));

        apiService
          .createMealLog(createdMeal)
          .then((res) => {
            if (res?.id) {
              get().updateMeal(createdMeal.id, { backendMealId: res.id });
            }
          })
          .catch(() => {});
      },

      unmarkSlotEaten: (slotId) => {
        const todayKey = getLocalIsoDate();
        const { planCompletions, todayMeals } = get();
        const mealId = planCompletions?.[todayKey]?.[slotId];
        const loggedMeal = mealId ? todayMeals.find((m) => m.id === mealId) : undefined;
        const backendMealId = loggedMeal?.backendMealId;

        if (mealId) {
          get().removeMeal(mealId);
        } else {
          set((state) => {
            const existingDay = state.planCompletions?.[todayKey];
            if (!existingDay || !(slotId in existingDay)) return state;
            const updatedDay = { ...existingDay };
            delete updatedDay[slotId];
            return {
              planCompletions: {
                ...(state.planCompletions || {}),
                [todayKey]: updatedDay,
              },
            };
          });
        }

        if (backendMealId) {
          apiService.deleteMealLog(backendMealId).catch(() => {});
        }
      },

      startBackgroundAnalysis: (imageUri, analysisPromise) => {
        set({
          pendingAnalysis: {
            status: 'analyzing',
            imageUri,
            startedAt: Date.now(),
          },
        });

        analysisPromise
          .then((res) => {
            if (res && res.detectedFoods && res.detectedFoods.length > 0) {
              set({
                pendingAnalysis: {
                  status: 'ready',
                  imageUri,
                  plateName: res.plateName ?? null,
                  detectedFood: res.detectedFoods[0],
                  detectedFoods: res.detectedFoods,
                },
              });
            } else if (get().useMockData) {
              // Fallback multi-item plate ONLY when mock mode is active
              set({
                pendingAnalysis: {
                  status: 'ready',
                  imageUri,
                  plateName: 'Izgara Tavuk & Kinoa Tabağı',
                  detectedFoods: [
                    {
                      id: 'bg-item-1',
                      foodName: 'Izgara Tavuk Göğsü',
                      portionGrams: 180,
                      confidenceScore: 0.95,
                      nutrition: {
                        calories: 297,
                        proteinGrams: 55.8,
                        carbsGrams: 0,
                        fatGrams: 6.5,
                        fiberGrams: 0,
                        sugarGrams: 0,
                        sodiumMg: 340,
                      },
                      ingredients: [
                        { name: 'Tavuk göğsü', grams: 165, calories: 272 },
                        { name: 'Zeytinyağı & baharat marine', grams: 15, calories: 25 },
                      ],
                    },
                    {
                      id: 'bg-item-2',
                      foodName: 'Kinoa & Akdeniz Salatası',
                      portionGrams: 150,
                      confidenceScore: 0.89,
                      nutrition: {
                        calories: 185,
                        proteinGrams: 5.2,
                        carbsGrams: 28.4,
                        fatGrams: 6.1,
                        fiberGrams: 4.8,
                        sugarGrams: 2.4,
                        sodiumMg: 210,
                      },
                      ingredients: [
                        { name: 'Haşlanmış kinoa', grams: 80, calories: 96 },
                        { name: 'Akdeniz yeşilliği & roka', grams: 35, calories: 10 },
                        { name: 'Çeri domates & salatalık', grams: 25, calories: 8 },
                        { name: 'Zeytinyağlı nar ekşili sos', grams: 10, calories: 71 },
                      ],
                    },
                  ],
                },
              });
            } else {
              set({
                pendingAnalysis: {
                  status: 'failed',
                  imageUri,
                  errorMessage:
                    'Tabağınızdaki yiyecekler tanımlanamadı. Daha net bir açıyla tekrar deneyin.',
                },
              });
            }
          })
          .catch((err: unknown) => {
            if (get().useMockData) {
              set({
                pendingAnalysis: {
                  status: 'ready',
                  imageUri,
                },
              });
            } else {
              const message =
                err instanceof Error && err.message
                  ? err.message
                  : 'Görsel analizi başarısız oldu. Bağlantınızı kontrol edip tekrar deneyin.';
              set({
                pendingAnalysis: {
                  status: 'failed',
                  imageUri,
                  errorMessage: message,
                },
              });
            }
          });
      },

      clearPendingAnalysis: () => {
        set({ pendingAnalysis: { status: 'idle' } });
      },

      addCustomRecipe: (recipe) => {
        const created: CustomRecipe = {
          ...recipe,
          id: `recipe-${Date.now()}`,
        };
        set((state) => ({
          customRecipes: [created, ...state.customRecipes],
        }));
      },

      removeCustomRecipe: (id) => {
        set((state) => ({
          customRecipes: state.customRecipes.filter((r) => r.id !== id),
        }));
      },

      addWeeklyWeightLog: (newWeightKg) => {
        const { userProfile, weeklyWeightLogs } = get();
        const roundedNew = Math.round(newWeightKg * 10) / 10;
        const prevWeight =
          weeklyWeightLogs.length > 0
            ? weeklyWeightLogs[weeklyWeightLogs.length - 1].weightKg
            : userProfile.weightKg;
        const deltaKg = Math.round((roundedNew - prevWeight) * 10) / 10;

        const dateStr = formatTurkishShortDate(new Date());

        const heightM = (userProfile.heightCm || 175) / 100;
        const updatedBmi = Math.round((roundedNew / (heightM * heightM)) * 10) / 10;

        const createdLog: WeeklyWeightEntry = {
          id: `ww-${Date.now()}`,
          dateStr,
          weekLabel: `${weeklyWeightLogs.length + 1}. Hafta`,
          weightKg: roundedNew,
          previousWeightKg: prevWeight,
          deltaKg,
          goalAtLog: userProfile.dietaryGoal,
        };

        set((state) => ({
          weeklyWeightLogs: [...state.weeklyWeightLogs, createdLog],
          userProfile: {
            ...state.userProfile,
            weightKg: roundedNew,
            bmi: updatedBmi,
            practicalBmr: undefined,
            practicalTdee: undefined,
            adjustedWeightKg: undefined,
            recommendedWaterMl: undefined,
          },
        }));
      },

      markWeeklyLogCalibrated: (logId, newTargetCalories) => {
        set((state) => ({
          weeklyWeightLogs: state.weeklyWeightLogs.map((log) =>
            log.id === logId
              ? { ...log, caloriesAdjustedTo: newTargetCalories }
              : log
          ),
        }));
      },

      getDailySummary: () => {
        const { todayMeals, userProfile, waterIntakeMl } = get();

        const totalCalories = todayMeals.reduce((acc, m) => acc + m.calories, 0);
        const totalProtein =
          Math.round(todayMeals.reduce((acc, m) => acc + m.proteinGrams, 0) * 10) / 10;
        const totalCarbs =
          Math.round(todayMeals.reduce((acc, m) => acc + m.carbsGrams, 0) * 10) / 10;
        const totalFat =
          Math.round(todayMeals.reduce((acc, m) => acc + m.fatGrams, 0) * 10) / 10;
        const totalFiber =
          Math.round(
            todayMeals.reduce(
              (acc, m) =>
                acc +
                (m.fiberGrams !== undefined ? m.fiberGrams : (m.carbsGrams || 0) * 0.14),
              0
            ) * 10
          ) / 10;
        const totalSugar =
          Math.round(
            todayMeals.reduce(
              (acc, m) =>
                acc +
                (m.sugarGrams !== undefined ? m.sugarGrams : (m.carbsGrams || 0) * 0.11),
              0
            ) * 10
          ) / 10;
        const totalSodium = Math.round(
          todayMeals.reduce(
            (acc, m) => acc + (m.sodiumMg !== undefined ? m.sodiumMg : m.calories * 1.1),
            0
          )
        );

        const remainingCalories = Math.max(0, userProfile.targetCalories - totalCalories);
        const calorieProgressPercent = Math.min(
          100,
          Math.round((totalCalories / (userProfile.targetCalories || 2100)) * 100)
        );
        const waterProgressPercent = Math.min(
          100,
          Math.round((waterIntakeMl / (userProfile.waterGoalMl || 2500)) * 100)
        );

        // Cal AI Inspired 0-100 Daily Health Score
        let score = 0;
        const targetCal = userProfile.targetCalories || 2100;
        const targetProt = userProfile.targetProteinGrams || 135;
        const targetWater = userProfile.waterGoalMl || 2500;

        // 1. Calorie Progression & Discipline (Max 40 pts)
        if (totalCalories > 0) {
          const calRatio = totalCalories / targetCal;
          if (calRatio <= 1.08) {
            score += Math.min(40, Math.round(calRatio * 40));
          } else {
            // Penalty if significantly over target calories
            const overPenalty = Math.min(25, Math.round((calRatio - 1.08) * 50));
            score += Math.max(15, 40 - overPenalty);
          }
        }

        // 2. Protein Goal Achievement (Max 35 pts)
        const proteinRatio = Math.min(1, totalProtein / targetProt);
        score += Math.round(proteinRatio * 35);

        // 3. Hydration Discipline (Max 15 pts)
        const waterRatio = Math.min(1, waterIntakeMl / targetWater);
        score += Math.round(waterRatio * 15);

        // 4. Dietary Fiber & Nutrient Quality Bonus (Max 10 pts)
        const fiberBonus = Math.min(10, Math.round((totalFiber / 25) * 10));
        score += fiberBonus;

        const healthScore = Math.max(0, Math.min(100, score));
        let healthScoreLabel = 'Güne Başlangıç 🌱';
        if (healthScore >= 80) healthScoreLabel = 'Mükemmel Denge 🌟';
        else if (healthScore >= 60) healthScoreLabel = 'İyi İlerleme 🔥';
        else if (healthScore >= 35) healthScoreLabel = 'Dengeli Gidişat ⚡';

        return {
          totalCalories,
          remainingCalories,
          totalProtein,
          totalCarbs,
          totalFat,
          totalFiber,
          totalSugar,
          totalSodium,
          calorieProgressPercent,
          waterProgressPercent,
          healthScore,
          healthScoreLabel,
        };
      },
    }),
    {
      name: 'diet-ai-storage',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.warn('[useDietStore] Rehydration error:', error);
        }
        const store = state ?? useDietStore.getState();
        // Ensure safe defaults when hydrating older persisted state
        useDietStore.setState((current) => ({
          activeDietPlan: current.activeDietPlan ?? null,
          dietPlanStatus: 'idle',
          regeneratingSlotId: null,
          planCompletions:
            current.planCompletions && typeof current.planCompletions === 'object'
              ? current.planCompletions
              : {},
          pendingChatPrompt: null,
          preferredPlanIntensity:
            current.preferredPlanIntensity === 'light' ||
            current.preferredPlanIntensity === 'moderate' ||
            current.preferredPlanIntensity === 'aggressive'
              ? current.preferredPlanIntensity
              : 'moderate',
          preferredPlanProteinLevel:
            current.preferredPlanProteinLevel === 'standard' ||
            current.preferredPlanProteinLevel === 'high' ||
            current.preferredPlanProteinLevel === 'extra_high'
              ? current.preferredPlanProteinLevel
              : 'standard',
          customApiBaseUrl:
            typeof current.customApiBaseUrl === 'string' && current.customApiBaseUrl.trim()
              ? current.customApiBaseUrl.trim()
              : null,
          systemHealth: null,
          isCheckingHealth: false,
          authRevision: 0,
          pendingAnalysis: { status: 'idle' },
        }));
        store.setHasHydrated(true);
        store.checkAndRollOverDay();
        if (!store.activeDietPlan && !store.useMockData) {
          store.syncActiveDietPlan().catch(() => {});
        }
      },
      partialize: (state) => ({
        userProfile: state.userProfile,
        todayMeals: state.todayMeals,
        waterIntakeMl: state.waterIntakeMl,
        streakDays: state.streakDays,
        customRecipes: state.customRecipes,
        weeklyWeightLogs: state.weeklyWeightLogs,
        useMockData: state.useMockData,
        isDarkMode: state.isDarkMode,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        lastActiveDate: state.lastActiveDate,
        chatMessages: state.chatMessages,
        dailyHistory: state.dailyHistory,
        customWeekPlan: state.customWeekPlan,
        activeDietPlan: state.activeDietPlan,
        planCompletions: state.planCompletions,
        preferredPlanIntensity: state.preferredPlanIntensity,
        preferredPlanProteinLevel: state.preferredPlanProteinLevel,
        customApiBaseUrl: state.customApiBaseUrl,
      }),
    }
  )
);
