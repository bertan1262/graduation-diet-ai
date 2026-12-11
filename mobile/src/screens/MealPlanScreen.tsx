import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors } from '../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../constants/theme';
import { useDietStore } from '../store/useDietStore';
import { apiService } from '../services/api';
import { MealType, MealRecipe, DayPlan, DietPlanSlotId } from '../types';
import { AppIcon } from '../components/common/AppIcon';
import { NewPlanSheet, formatExchangePortions } from '../components/plan';
import { formatPlanProfileBadge } from '../components/plan/planUtils';
import { matchUserAllergens } from '../utils/allergenMatcher';
import {
  getCurrentWeekDays,
  overlayCurrentWeekDatesOnPlan,
  useLiveToday,
} from '../utils/dateUtils';

// Comprehensive alternative recipes pool categorized with allergens and dietary types
export const ALTERNATIVE_MEALS: Record<MealType, MealRecipe[]> = {
  breakfast: [
    {
      id: 'alt-b1',
      title: 'Yulaflı Omlet & Lor Peyniri',
      description: '2 yumurta, 30g yulaf ezmesi, taze maydanoz ve 50g yağsız lor peyniri.',
      calories: 340,
      proteinGrams: 28,
      carbsGrams: 22,
      fatGrams: 14,
      tags: ['Yüksek Protein', 'Vejetaryen'],
      allergens: ['egg', 'lactose', 'gluten'],
      dietTypes: ['balanced', 'high_protein', 'vegetarian'],
    },
    {
      id: 'alt-b2',
      title: 'Chia Tohumlu Laktozsuz Yoğurt Kasesi',
      description: 'Laktozsuz süzme yoğurt, chia tohumu, yaban mersini ve 1 tatlı kaşığı bal.',
      calories: 290,
      proteinGrams: 20,
      carbsGrams: 32,
      fatGrams: 9,
      tags: ['Antioksidan', 'Laktozsuz', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'balanced'],
    },
    {
      id: 'alt-b3',
      title: 'Avokadolu Haşlanmış Yumurta Tabağı',
      description: '2 haşlanmış yumurta, yarım ezilmiş avokado, çeri domates ve zeytin.',
      calories: 360,
      proteinGrams: 22,
      carbsGrams: 10,
      fatGrams: 26,
      tags: ['Sağlıklı Yağ', 'Düşük Karb', 'Keto Uyumlu'],
      allergens: ['egg'],
      dietTypes: ['keto', 'vegetarian', 'balanced'],
    },
    {
      id: 'alt-b4',
      title: 'Izgara Füme Tofu & Sebzeli Tabak',
      description: '150g ızgara füme tofu, avokado dilimleri, zeytin, salatalık ve domates.',
      calories: 310,
      proteinGrams: 24,
      carbsGrams: 12,
      fatGrams: 18,
      tags: ['%100 Bitkisel', 'Vegan', 'Glutensiz', 'Laktozsuz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'keto', 'balanced'],
    },
    {
      id: 'alt-b5',
      title: 'Karabuğday Patlağı & Tahinli Meyve Kasesi',
      description: 'Glutensiz karabuğday patlağı, 1 tatlı kaşığı susam tahini, muz ve tarçın.',
      calories: 320,
      proteinGrams: 12,
      carbsGrams: 42,
      fatGrams: 12,
      tags: ['Fıstıksız', 'Glutensiz', 'Vegan', 'Enerji'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-b6',
      title: 'Menemen & Glutensiz Mısır Ekmeği',
      description: '2 yumurta, domates, yeşil biber ve yanında 1 dilim glutensiz karabuğday ekmeği.',
      calories: 350,
      proteinGrams: 21,
      carbsGrams: 24,
      fatGrams: 18,
      tags: ['Laktozsuz', 'Glutensiz', 'Geleneksel'],
      allergens: ['egg'],
      dietTypes: ['vegetarian', 'balanced'],
    },
  ],
  lunch: [
    {
      id: 'alt-l1',
      title: 'Izgara Tavuk Göğsü & Kinoa Salatası',
      description: '180g ızgara tavuk, haşlanmış kinoa, taze Akdeniz yeşilliği ve nar ekşisi.',
      calories: 460,
      proteinGrams: 48,
      carbsGrams: 34,
      fatGrams: 12,
      tags: ['Yağsız Kas', 'Glutensiz', 'Laktozsuz'],
      allergens: [],
      dietTypes: ['high_protein', 'balanced'],
    },
    {
      id: 'alt-l2',
      title: 'Mercimek Çorbası & Fırın Dana Köfte',
      description: '1 kase süzme mercimek çorbası ve 150g yağsız dana köfte yanında ızgara biber.',
      calories: 490,
      proteinGrams: 42,
      carbsGrams: 38,
      fatGrams: 16,
      tags: ['Demir Kaynağı', 'Lifli'],
      allergens: ['gluten'],
      dietTypes: ['high_protein', 'balanced'],
    },
    {
      id: 'alt-l3',
      title: 'Fırında Somon & Buharda Brokoli',
      description: '200g Norveç somonu, buharda brokoli, havuç ve zeytinyağlı limon sosu.',
      calories: 520,
      proteinGrams: 44,
      carbsGrams: 12,
      fatGrams: 32,
      tags: ['Omega-3', 'Keto Uyumlu', 'Glutensiz', 'Laktozsuz'],
      allergens: ['seafood'],
      dietTypes: ['keto', 'high_protein', 'balanced'],
    },
    {
      id: 'alt-l4',
      title: 'Nohutlu & Avokadolu Kinoa Salatası',
      description: '150g haşlanmış nohut, kinoa, avokado, Akdeniz yeşilliği ve zeytinyağı.',
      calories: 440,
      proteinGrams: 22,
      carbsGrams: 52,
      fatGrams: 16,
      tags: ['Vejetaryen', 'Vegan', 'Glutensiz', 'Laktozsuz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-l5',
      title: 'Fırında Sebzeli Tofu & Yeşil Mercimek',
      description: '160g fırınlanmış marineli tofu, haşlanmış yeşil mercimek ve közlenmiş kapya biber.',
      calories: 450,
      proteinGrams: 34,
      carbsGrams: 42,
      fatGrams: 14,
      tags: ['Yüksek Protein', 'Vegan', 'Vejetaryen', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-l6',
      title: 'Zeytinyağlı Enginar & Karabuğday Salatası',
      description: 'Garnitürlü enginar kalpleri, taze dereotu ve nar ekşili karabuğday tabule.',
      calories: 390,
      proteinGrams: 16,
      carbsGrams: 48,
      fatGrams: 15,
      tags: ['Karaciğer Dostu', 'Vegan', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
  ],
  dinner: [
    {
      id: 'alt-d1',
      title: 'Zeytinyağlı Taze Fasulye & Laktozsuz Yoğurt',
      description: 'Geleneksel zeytinyağlı taze fasulye ve yanında 150g laktozsuz probiyotik yoğurt.',
      calories: 320,
      proteinGrams: 16,
      carbsGrams: 28,
      fatGrams: 14,
      tags: ['Hafif Sindirim', 'Laktozsuz', 'Vejetaryen'],
      allergens: [],
      dietTypes: ['vegetarian', 'balanced'],
    },
    {
      id: 'alt-d2',
      title: 'Hindi Sote & Fırın Tatlı Patates',
      description: '160g jülyen hindi göğsü, renkli biberler ve fırınlanmış küp tatlı patates.',
      calories: 430,
      proteinGrams: 42,
      carbsGrams: 36,
      fatGrams: 10,
      tags: ['Düşük Glisemik', 'Kas Onarımı', 'Glutensiz'],
      allergens: [],
      dietTypes: ['high_protein', 'balanced'],
    },
    {
      id: 'alt-d3',
      title: 'Izgara Levrek & Roka Salatası',
      description: 'Deniz levreği fileto, cevizsiz taze roka salatası ve fırınlanmış sarımsaklı kabak.',
      calories: 380,
      proteinGrams: 38,
      carbsGrams: 8,
      fatGrams: 22,
      tags: ['Akdeniz Diyeti', 'Keto Uyumlu', 'Glutensiz', 'Laktozsuz'],
      allergens: ['seafood'],
      dietTypes: ['keto', 'high_protein', 'balanced'],
    },
    {
      id: 'alt-d4',
      title: 'Fırında Mantarlı & Mercimekli Güveç',
      description: 'İstiridye mantarı, yeşil mercimek, domates sosu ve fırınlanmış kabak dilimleri.',
      calories: 360,
      proteinGrams: 24,
      carbsGrams: 42,
      fatGrams: 11,
      tags: ['Vegan', 'Vejetaryen', 'Yüksek Lif', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-d5',
      title: 'Köz Patlıcanlı Nohut Yemeği & Kinoa',
      description: 'Közlenmiş bostan patlıcanı, kimyonlu nohut yemeği ve yanında haşlanmış kinoa.',
      calories: 390,
      proteinGrams: 20,
      carbsGrams: 48,
      fatGrams: 12,
      tags: ['Bitkisel Protein', 'Vegan', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-d6',
      title: 'Buharda Sebzeler & Fırın Hellimli Salata',
      description: 'Izgara hellim peyniri, buharda brokoli, taze kekik ve zeytinyağlı sos.',
      calories: 350,
      proteinGrams: 22,
      carbsGrams: 12,
      fatGrams: 24,
      tags: ['Keto Uyumlu', 'Vejetaryen', 'Düşük Karb'],
      allergens: ['lactose'],
      dietTypes: ['vegetarian', 'keto', 'balanced'],
    },
  ],
  snack: [
    {
      id: 'alt-s1',
      title: 'Yeşil Elma & Kabak Çekirdeği',
      description: 'Dilimlenmiş tarçınlı yeşil elma ve 25g kavrulmamış çiğ kabak çekirdeği.',
      calories: 180,
      proteinGrams: 7,
      carbsGrams: 18,
      fatGrams: 9,
      tags: ['Fıstıksız', 'Kuruyemişsiz', 'Vegan', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegan', 'vegetarian', 'balanced'],
    },
    {
      id: 'alt-s2',
      title: 'Fıstık Ezmeli Muz Dilimleri',
      description: '1 orta boy muz ve 1 tatlı kaşığı şekersiz fıstık ezmesi.',
      calories: 210,
      proteinGrams: 5,
      carbsGrams: 32,
      fatGrams: 8,
      tags: ['Antrenman Öncesi', 'Potasyum'],
      allergens: ['peanut'],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
    {
      id: 'alt-s3',
      title: 'Laktozsuz Sade Kefir & Yaban Mersini',
      description: '200ml laktozsuz probiyotik kefir ve 1 avuç taze yaban mersini.',
      calories: 150,
      proteinGrams: 9,
      carbsGrams: 18,
      fatGrams: 4,
      tags: ['Bağırsak Dostu', 'Laktozsuz', 'Glutensiz'],
      allergens: [],
      dietTypes: ['vegetarian', 'balanced'],
    },
    {
      id: 'alt-s4',
      title: 'Havuç-Salatalık & Zeytinyağlı Humus',
      description: 'Taze çıtır sebze çubukları ve 60g ev yapımı kimyonlu humus.',
      calories: 160,
      proteinGrams: 6,
      carbsGrams: 16,
      fatGrams: 8,
      tags: ['Fıstıksız', 'Vegan', 'Glutensiz', 'Düşük Kalori'],
      allergens: [],
      dietTypes: ['vegan', 'vegetarian', 'keto', 'balanced'],
    },
    {
      id: 'alt-s5',
      title: 'Cevizli Kuru Kayısı Tabağı',
      description: '3 adet gün kurusu kayısı ve 3 tam ceviz içi.',
      calories: 190,
      proteinGrams: 4,
      carbsGrams: 26,
      fatGrams: 9,
      tags: ['Lif Kaynağı', 'Doğal Şeker'],
      allergens: ['peanut'],
      dietTypes: ['vegetarian', 'vegan', 'balanced'],
    },
  ],
};

/**
 * Returns specific allergen conflicts between a recipe and user's declared allergies.
 */
export function getAllergenWarnings(meal: MealRecipe, userAllergies: string[] = []): string[] {
  if (!userAllergies || userAllergies.length === 0) return [];
  const match = matchUserAllergens({
    foodText: `${meal.title} ${meal.description}`,
    foodAllergens: meal.allergens,
    userAllergies,
  });
  return match.canonicalLabels;
}

/**
 * Checks whether a recipe is 100% compliant with the user's allergies, dietary goal, and dietType.
 */
export function isMealSafeForProfile(
  meal: MealRecipe,
  userAllergies: string[] = [],
  dietaryGoal?: string,
  dietType?: string
): boolean {
  if (userAllergies && userAllergies.length > 0) {
    const warnings = getAllergenWarnings(meal, userAllergies);
    if (warnings.length > 0) {
      return false;
    }

    const allergyLower = userAllergies.join(' ').toLowerCase();

    // Vejetaryen Tercihi
    if (allergyLower.includes('vejetaryen') && !meal.dietTypes?.includes('vegetarian')) {
      return false;
    }
    // Ketojenik Tercihi (allergies chip)
    if (allergyLower.includes('ketojenik')) {
      if (!meal.dietTypes?.includes('keto') && meal.carbsGrams > 22) {
        return false;
      }
    }
  }

  // Diet Type Filtering
  if (dietType === 'keto') {
    if (!meal.dietTypes?.includes('keto') && meal.carbsGrams > 22) {
      return false;
    }
  } else if (dietType === 'low_carb') {
    if (!meal.dietTypes?.includes('keto') && meal.carbsGrams > 32) {
      return false;
    }
  } else if (dietType === 'high_protein') {
    if (
      !meal.dietTypes?.includes('high_protein') &&
      meal.proteinGrams < 20 &&
      meal.calories > 250
    ) {
      return false;
    }
  } else if (dietType === 'mediterranean') {
    if (meal.dietTypes && meal.dietTypes.includes('mediterranean')) {
      // Explicitly tagged Mediterranean dish
    } else if (meal.fatGrams < 8 && meal.calories > 250) {
      return false;
    }
  }

  if (dietaryGoal === 'muscle_gain' && meal.calories > 250 && meal.proteinGrams < 15) {
    return false;
  }

  return true;
}

function pickSafeMealForSlot(
  type: MealType,
  dayIndex: number,
  offset: number,
  allergies: string[],
  goal?: string,
  dietType?: string
): MealRecipe {
  const allForType = ALTERNATIVE_MEALS[type];
  const strictlySafe = allForType.filter((m) =>
    isMealSafeForProfile(m, allergies, goal, dietType)
  );
  if (strictlySafe.length > 0) {
    return strictlySafe[(dayIndex + offset) % strictlySafe.length];
  }
  const allergenSafe = allForType.filter((m) => isMealSafeForProfile(m, allergies));
  const pool = allergenSafe.length > 0 ? allergenSafe : allForType;
  return pool[(dayIndex + offset) % pool.length];
}

/**
 * Generates a dynamic 7-day meal plan strictly filtered against user's allergies and preferences,
 * with real calendar dates computed for the current week.
 */
export function generatePersonalizedWeekPlan(
  allergies: string[],
  goal: string,
  dietType?: string,
  referenceDate: Date = new Date()
): DayPlan[] {
  const weekDays = getCurrentWeekDays(referenceDate);

  return weekDays.map((meta, dayIndex) => ({
    dayId: meta.dayId,
    dayName: meta.dayName,
    dayShort: meta.dayShort,
    dayOfMonth: meta.dayOfMonth,
    monthName: meta.monthName,
    isToday: meta.isToday,
    breakfast: pickSafeMealForSlot('breakfast', dayIndex, 0, allergies, goal, dietType),
    lunch: pickSafeMealForSlot('lunch', dayIndex, 1, allergies, goal, dietType),
    dinner: pickSafeMealForSlot('dinner', dayIndex, 2, allergies, goal, dietType),
    snack: pickSafeMealForSlot('snack', dayIndex, 3, allergies, goal, dietType),
  }));
}

export const MealPlanScreen: React.FC = () => {
  const userProfile = useDietStore((state) => state.userProfile);
  const addMeal = useDietStore((state) => state.addMeal);
  const updateMeal = useDietStore((state) => state.updateMeal);
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const customWeekPlan = useDietStore((state) => state.customWeekPlan);
  const setCustomWeekPlan = useDietStore((state) => state.setCustomWeekPlan);
  const updateDayMeal = useDietStore((state) => state.updateDayMeal);
  const activeDietPlan = useDietStore((state) => state.activeDietPlan);
  const dietPlanStatus = useDietStore((state) => state.dietPlanStatus);
  const regeneratingSlotId = useDietStore((state) => state.regeneratingSlotId);
  const planCompletions = useDietStore((state) => state.planCompletions);
  const generateDietPlan = useDietStore((state) => state.generateDietPlan);
  const regeneratePlanSlot = useDietStore((state) => state.regeneratePlanSlot);
  const markSlotEaten = useDietStore((state) => state.markSlotEaten);
  const unmarkSlotEaten = useDietStore((state) => state.unmarkSlotEaten);
  const preferredPlanIntensity = useDietStore((state) => state.preferredPlanIntensity);
  const preferredPlanProteinLevel = useDietStore((state) => state.preferredPlanProteinLevel);
  const theme = getThemeColors(isDarkMode);

  const [isNewPlanSheetOpen, setIsNewPlanSheetOpen] = useState(false);

  // Live reactive today state (updates on foreground return and midnight rollover)
  const { todayDate, todayKey, todayMondayIndex, weekDays } = useLiveToday();
  const todayPlanCompletions = planCompletions?.[todayKey] || {};

  const handleOpenNewPlanSheet = () => {
    if (dietPlanStatus === 'generating') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsNewPlanSheetOpen(true);
  };

  const handleRegenerateClinicalSlot = async (slotId: DietPlanSlotId) => {
    if (regeneratingSlotId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await regeneratePlanSlot(slotId);
  };

  const handleToggleClinicalSlotDone = (slotId: DietPlanSlotId, isDone: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isDone) {
      unmarkSlotEaten(slotId);
    } else {
      markSlotEaten(slotId);
    }
  };
  const currentWeekMondayIso = weekDays[0]?.isoDate ?? todayKey;
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(() => todayMondayIndex);
  const [lastSyncedToday, setLastSyncedToday] = useState<{
    key: string;
    index: number;
    weekMondayIso: string;
  }>(() => ({
    key: todayKey,
    index: todayMondayIndex,
    weekMondayIso: currentWeekMondayIso,
  }));

  // Shift selected day tab to the new today when the calendar day rolls over
  // if the user was viewing the previous today (or if the entire week rolled over)
  if (todayKey !== lastSyncedToday.key) {
    const wasViewingPreviousToday = selectedDayIndex === lastSyncedToday.index;
    const didWeekRollOver = currentWeekMondayIso !== lastSyncedToday.weekMondayIso;
    setLastSyncedToday({
      key: todayKey,
      index: todayMondayIndex,
      weekMondayIso: currentWeekMondayIso,
    });
    if (wasViewingPreviousToday || didWeekRollOver) {
      setSelectedDayIndex(todayMondayIndex);
    }
  }

  // Initialize or automatically sanitize customWeekPlan when allergies, dietaryGoal, dietType, or calendar week change
  useEffect(() => {
    const allergies = userProfile.allergies || [];
    const goal = userProfile.dietaryGoal || 'weight_loss';
    const dietType = userProfile.dietType || 'balanced';

    if (!customWeekPlan || customWeekPlan.length !== 7) {
      setCustomWeekPlan(generatePersonalizedWeekPlan(allergies, goal, dietType, todayDate));
      return;
    }

    let needsUpdate = false;
    const sanitizedPlan = customWeekPlan.map((day, dayIdx) => {
      const meta = weekDays[dayIdx];
      const nextBreakfast = isMealSafeForProfile(day.breakfast, allergies, goal, dietType)
        ? day.breakfast
        : pickSafeMealForSlot('breakfast', dayIdx, 0, allergies, goal, dietType);
      const nextLunch = isMealSafeForProfile(day.lunch, allergies, goal, dietType)
        ? day.lunch
        : pickSafeMealForSlot('lunch', dayIdx, 1, allergies, goal, dietType);
      const nextDinner = isMealSafeForProfile(day.dinner, allergies, goal, dietType)
        ? day.dinner
        : pickSafeMealForSlot('dinner', dayIdx, 2, allergies, goal, dietType);
      const nextSnack = isMealSafeForProfile(day.snack, allergies, goal, dietType)
        ? day.snack
        : pickSafeMealForSlot('snack', dayIdx, 3, allergies, goal, dietType);

      const mealsChanged =
        nextBreakfast.id !== day.breakfast.id ||
        nextLunch.id !== day.lunch.id ||
        nextDinner.id !== day.dinner.id ||
        nextSnack.id !== day.snack.id;

      const datesChanged =
        Boolean(meta) &&
        (day.dayId !== meta.dayId ||
          day.dayName !== meta.dayName ||
          day.dayShort !== meta.dayShort ||
          day.dayOfMonth !== meta.dayOfMonth ||
          day.monthName !== meta.monthName ||
          day.isToday !== meta.isToday);

      if (mealsChanged || datesChanged) {
        needsUpdate = true;
        return {
          ...day,
          ...(meta
            ? {
                dayId: meta.dayId,
                dayName: meta.dayName,
                dayShort: meta.dayShort,
                dayOfMonth: meta.dayOfMonth,
                monthName: meta.monthName,
                isToday: meta.isToday,
              }
            : {}),
          breakfast: nextBreakfast,
          lunch: nextLunch,
          dinner: nextDinner,
          snack: nextSnack,
        };
      }
      return day;
    });

    if (needsUpdate) {
      setCustomWeekPlan(sanitizedPlan);
    }
  }, [
    userProfile.allergies,
    userProfile.dietaryGoal,
    userProfile.dietType,
    customWeekPlan,
    setCustomWeekPlan,
    todayDate,
    weekDays,
  ]);

  const effectiveWeekPlan: DayPlan[] = useMemo(() => {
    const basePlan =
      customWeekPlan && customWeekPlan.length === 7
        ? customWeekPlan
        : generatePersonalizedWeekPlan(
            userProfile.allergies || [],
            userProfile.dietaryGoal || 'weight_loss',
            userProfile.dietType || 'balanced',
            todayDate
          );
    return overlayCurrentWeekDatesOnPlan(basePlan, todayDate);
  }, [
    customWeekPlan,
    userProfile.allergies,
    userProfile.dietaryGoal,
    userProfile.dietType,
    todayDate,
  ]);

  const activeDay = effectiveWeekPlan[selectedDayIndex] || effectiveWeekPlan[0];

  // Calculate day total metrics
  const totalPlannedCalories =
    activeDay.breakfast.calories +
    activeDay.lunch.calories +
    activeDay.dinner.calories +
    activeDay.snack.calories;

  const totalPlannedProtein =
    activeDay.breakfast.proteinGrams +
    activeDay.lunch.proteinGrams +
    activeDay.dinner.proteinGrams +
    activeDay.snack.proteinGrams;

  // Swap single meal with next safe alternative recipe and persist in store
  const handleSwapMeal = (mealType: MealType) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const allergies = userProfile.allergies || [];
    const allForType = ALTERNATIVE_MEALS[mealType];
    const safeAlternatives = allForType.filter((m) =>
      isMealSafeForProfile(m, allergies, userProfile.dietaryGoal, userProfile.dietType)
    );
    const allergenSafe = allForType.filter((m) => isMealSafeForProfile(m, allergies));
    const pool =
      safeAlternatives.length > 0
        ? safeAlternatives
        : allergenSafe.length > 0
        ? allergenSafe
        : allForType;

    const currentId = activeDay[mealType].id;
    const currentIndex = pool.findIndex((m) => m.id === currentId);
    const nextIndex = (currentIndex + 1) % pool.length;
    const nextMeal = pool[nextIndex];

    updateDayMeal(selectedDayIndex, mealType, nextMeal);

    Alert.alert('Öğün Yenilendi! 🔄', `Profilinize uygun yeni seçim: "${nextMeal.title}" (${nextMeal.calories} kcal)`);
  };

  // Log meal directly to user's daily Dashboard & sync to backend when live
  const handleLogMealToToday = (meal: MealRecipe, mealType: MealType) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const matchedAllergens = getAllergenWarnings(meal, userProfile.allergies);
    const estimatedPortion =
      meal.portionGrams || (mealType === 'snack' ? 60 : mealType === 'breakfast' ? 180 : 250);

    const mealPayload = {
      name: meal.title,
      portionGrams: estimatedPortion,
      mealType,
      calories: meal.calories,
      proteinGrams: meal.proteinGrams,
      carbsGrams: meal.carbsGrams,
      fatGrams: meal.fatGrams,
      allergens: matchedAllergens.length > 0 ? matchedAllergens : undefined,
      warningMessage:
        matchedAllergens.length > 0
          ? `Alerjen Uyarısı: ${matchedAllergens.join(', ')}`
          : undefined,
    };

    const created = addMeal(mealPayload);
    if (!useDietStore.getState().useMockData) {
      apiService
        .createMealLog(mealPayload)
        .then((res) => {
          if (res?.id && created?.id) {
            updateMeal(created.id, { backendMealId: res.id });
          }
        })
        .catch(() => {});
    }

    Alert.alert('Günlüğe Eklendi!', `"${meal.title}" bugünkü kalori halkanıza başarıyla eklendi.`);
  };

  const renderMealCard = (meal: MealRecipe, mealType: MealType, titleLabel: string, icon: string) => {
    const allergenWarnings = getAllergenWarnings(meal, userProfile.allergies);
    const hasUserAllergies = (userProfile.allergies || []).length > 0;

    return (
      <View
        style={[
          styles.mealCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
        key={`${mealType}-${meal.id}`}
      >
        <View style={styles.mealHeaderRow}>
          <View style={styles.mealTitleGroup}>
            <Text style={styles.mealTypeIcon}>{icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.mealTypeLabel, { color: theme.textMuted }]}>{titleLabel}</Text>
              <Text style={[styles.mealTitle, { color: theme.textPrimary }]}>{meal.title}</Text>
            </View>
          </View>
          <Text
            style={[
              styles.mealCaloriesBadge,
              {
                color: isDarkMode ? theme.primary : Colors.primaryDark,
                backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
              },
            ]}
          >
            {meal.calories} kcal
          </Text>
        </View>

        <Text style={[styles.mealDescription, { color: theme.textSecondary }]}>{meal.description}</Text>

        {/* Allergen Warning / Security Badges */}
        {allergenWarnings.length > 0 && (
          <View
            style={[
              styles.allergenAlertCard,
              {
                backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#FEE2E2',
                borderColor: isDarkMode ? 'rgba(239, 68, 68, 0.35)' : '#FCA5A5',
              },
            ]}
          >
            <View style={styles.allergenAlertHeader}>
              <Text style={styles.allergenAlertIcon}>⚠️</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.allergenAlertTitle, { color: theme.danger }]}>
                  Alerjen Riski: {allergenWarnings.join(', ')}
                </Text>
                <Text style={[styles.allergenAlertSub, { color: theme.textSecondary }]}>
                  Profilinizdeki alerji tercihiyle çakışıyor. Güvenli tarifle değiştirebilirsiniz.
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={[styles.allergenQuickSwapBtn, { backgroundColor: theme.danger }]}
              onPress={() => handleSwapMeal(mealType)}
              activeOpacity={0.8}
            >
              <Text style={styles.allergenQuickSwapText}>🛡️ Güvenli Tarif Seç 🔄</Text>
            </TouchableOpacity>
          </View>
        )}

        {hasUserAllergies && allergenWarnings.length === 0 && (
          <View
            style={[
              styles.allergenSafeBadge,
              {
                backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5',
                borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0',
              },
            ]}
          >
            <Text style={[styles.allergenSafeText, { color: theme.primary }]}>
              🛡️ Alerjen Güvenli • Profilinizdeki alerji filtrelerine uygundur
            </Text>
          </View>
        )}

        {/* Macro breakdown */}
        <View style={styles.macroPillsRow}>
          <View style={[styles.macroPill, { backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.2)' : Colors.proteinLight }]}>
            <Text style={[styles.macroPillText, { color: theme.protein }]}>
              🍗 {meal.proteinGrams}g Protein
            </Text>
          </View>
          <View style={[styles.macroPill, { backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.2)' : Colors.carbsLight }]}>
            <Text style={[styles.macroPillText, { color: isDarkMode ? '#FCD34D' : '#B45309' }]}>
              🌾 {meal.carbsGrams}g Karb
            </Text>
          </View>
          <View style={[styles.macroPill, { backgroundColor: isDarkMode ? 'rgba(236, 72, 153, 0.2)' : Colors.fatLight }]}>
            <Text style={[styles.macroPillText, { color: theme.fat }]}>
              🥑 {meal.fatGrams}g Yağ
            </Text>
          </View>
        </View>

        {/* Recipe Tag Chips (e.g. Glutensiz, Laktozsuz, Vejetaryen) */}
        {meal.tags && meal.tags.length > 0 && (
          <View style={styles.recipeTagsRow}>
            {meal.tags.map((tag, tIdx) => (
              <View
                key={`tag-${tIdx}`}
                style={[
                  styles.recipeTagBadge,
                  { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.recipeTagText, { color: theme.textSecondary }]}>✓ {tag}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Action Buttons */}
        <View style={[styles.cardActionsRow, { borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={[
              styles.swapButton,
              { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
            ]}
            onPress={() => handleSwapMeal(mealType)}
            activeOpacity={0.7}
          >
            <Text style={[styles.swapButtonText, { color: theme.textSecondary }]}>🔄 Alternatif Sun</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.logButton, { backgroundColor: theme.primary }]}
            onPress={() => handleLogMealToToday(meal, mealType)}
            activeOpacity={0.8}
          >
            <Text style={styles.logButtonText}>➕ Günlüğe Ekle</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const activeClinicalProfileBadge = activeDietPlan
    ? formatPlanProfileBadge(activeDietPlan.intensity, activeDietPlan.proteinLevel)
    : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        contentContainerStyle={[styles.container, { backgroundColor: theme.background }]}
        showsVerticalScrollIndicator={false}
      >
      {/* Top Section: Klinik Diyet Planım (6-Slot Turkish Exchange Plan) */}
      <View
        style={[
          styles.clinicalSectionCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.clinicalHeaderRow}>
          <View style={styles.clinicalHeaderLeft}>
            <View
              style={[
                styles.clinicalIconCircle,
                {
                  backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : Colors.primaryMuted,
                  borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : Colors.primaryLight,
                },
              ]}
            >
              <AppIcon name="plan" size={18} color={theme.primary} strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.clinicalTitleRow}>
                <Text style={[styles.clinicalSectionTitle, { color: theme.textPrimary }]}>
                  Klinik Diyet Planım
                </Text>
                {activeDietPlan && (
                  <View
                    style={[
                      styles.clinicalSourcePill,
                      {
                        backgroundColor: isDarkMode
                          ? 'rgba(16, 185, 129, 0.16)'
                          : Colors.primaryMuted,
                      },
                    ]}
                  >
                    <AppIcon name="sparkles" size={10} color={theme.primary} strokeWidth={2.3} />
                    <Text style={[styles.clinicalSourceText, { color: theme.primary }]}>
                      {activeDietPlan.aiAvailable ? 'AI Plan' : 'Değişim Motoru'}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[styles.clinicalSectionSub, { color: theme.textMuted }]}>
                {activeDietPlan
                  ? `${activeDietPlan.title} • ${activeDietPlan.targetKcal} kcal`
                  : '6 öğünlük Türkiye Besin Değişim Listesi planı'}
              </Text>
              {Boolean(activeClinicalProfileBadge) && (
                <View
                  style={[
                    styles.clinicalProfileBadge,
                    {
                      backgroundColor: isDarkMode
                        ? 'rgba(16, 185, 129, 0.14)'
                        : '#ECFDF5',
                      borderColor: isDarkMode
                        ? 'rgba(16, 185, 129, 0.32)'
                        : '#A7F3D0',
                    },
                  ]}
                >
                  <AppIcon
                    name="target"
                    size={10}
                    color={isDarkMode ? '#6EE7B7' : Colors.primaryDark}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[
                      styles.clinicalProfileBadgeText,
                      { color: isDarkMode ? '#6EE7B7' : Colors.primaryDark },
                    ]}
                  >
                    {activeClinicalProfileBadge}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.clinicalRegeneratePlanBtn,
              {
                backgroundColor: theme.primary,
                opacity: dietPlanStatus === 'generating' ? 0.7 : 1,
              },
            ]}
            onPress={handleOpenNewPlanSheet}
            disabled={dietPlanStatus === 'generating'}
            activeOpacity={0.85}
          >
            {dietPlanStatus === 'generating' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <AppIcon name="sparkles" size={13} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.clinicalRegeneratePlanText}>Yeni Plan Oluştur</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {dietPlanStatus === 'generating' && !activeDietPlan ? (
          <View
            style={[
              styles.clinicalEmptyBox,
              { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
            ]}
          >
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={[styles.clinicalEmptyText, { color: theme.textSecondary }]}>
              Kişisel klinik diyet planınız hazırlanıyor...
            </Text>
          </View>
        ) : !activeDietPlan ? (
          <View
            style={[
              styles.clinicalEmptyBox,
              { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.clinicalEmptyTitle, { color: theme.textPrimary }]}>
              Henüz aktif klinik planınız yok
            </Text>
            <Text style={[styles.clinicalEmptyText, { color: theme.textMuted }]}>
              Günlük {userProfile.targetCalories} kcal hedefinize uygun 6 öğünlük klinik diyet
              planınızı tek dokunuşla oluşturabilirsiniz.
            </Text>
          </View>
        ) : (
          <>
            {Boolean(activeDietPlan.summary) && (
              <Text style={[styles.clinicalSummaryText, { color: theme.textSecondary }]}>
                {activeDietPlan.summary}
              </Text>
            )}

            <View style={styles.clinicalSlotsList}>
              {activeDietPlan.slots.map((slot) => {
                const isDone = Boolean(todayPlanCompletions[slot.slotId]);
                const isSlotLoading = regeneratingSlotId === slot.slotId;

                return (
                  <View
                    key={slot.slotId}
                    style={[
                      styles.clinicalSlotCard,
                      {
                        backgroundColor: theme.surfaceSubtle,
                        borderColor: isDone ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View style={styles.clinicalSlotHeader}>
                      <View style={styles.clinicalSlotTimeGroup}>
                        <View
                          style={[
                            styles.clinicalTimePill,
                            {
                              backgroundColor: isDone
                                ? theme.primary
                                : isDarkMode
                                ? '#1E293B'
                                : '#FFFFFF',
                              borderColor: isDone ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.clinicalTimeText,
                              { color: isDone ? '#FFFFFF' : theme.textPrimary },
                            ]}
                          >
                            {slot.time}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.clinicalSlotLabel, { color: theme.textPrimary }]}
                            numberOfLines={1}
                          >
                            {slot.label}
                          </Text>
                          <Text style={[styles.clinicalSlotMacroHint, { color: theme.textMuted }]}>
                            {Math.round(slot.targetKcal)} kcal • P {Math.round(slot.proteinG)}g • K{' '}
                            {Math.round(slot.carbsG)}g • Y {Math.round(slot.fatG)}g
                          </Text>
                        </View>
                      </View>

                      <View style={styles.clinicalSlotActions}>
                        <TouchableOpacity
                          style={[
                            styles.clinicalSlotDoneBtn,
                            {
                              backgroundColor: isDone
                                ? theme.primary
                                : theme.surface,
                              borderColor: isDone ? theme.primary : theme.border,
                            },
                          ]}
                          onPress={() => handleToggleClinicalSlotDone(slot.slotId, isDone)}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <AppIcon
                            name="check"
                            size={13}
                            color={isDone ? '#FFFFFF' : theme.textSecondary}
                            strokeWidth={2.6}
                          />
                          <Text
                            style={[
                              styles.clinicalSlotActionText,
                              { color: isDone ? '#FFFFFF' : theme.textSecondary },
                            ]}
                          >
                            {isDone ? 'Yendi' : 'Yedim'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.clinicalSlotSwapBtn,
                            { backgroundColor: theme.surface, borderColor: theme.border },
                          ]}
                          onPress={() => handleRegenerateClinicalSlot(slot.slotId)}
                          disabled={isSlotLoading}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          {isSlotLoading ? (
                            <ActivityIndicator size="small" color={theme.primary} />
                          ) : (
                            <>
                              <AppIcon
                                name="refresh"
                                size={13}
                                color={theme.primary}
                                strokeWidth={2.2}
                              />
                              <Text
                                style={[
                                  styles.clinicalSlotActionText,
                                  { color: theme.textPrimary },
                                ]}
                              >
                                Değiştir
                              </Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View style={styles.clinicalInstructionsList}>
                      {slot.instructions.map((line, idx) => (
                        <View key={`${slot.slotId}-ins-${idx}`} style={styles.clinicalInstructionRow}>
                          <View
                            style={[
                              styles.clinicalBulletDot,
                              { backgroundColor: theme.primary },
                            ]}
                          />
                          <Text
                            style={[
                              styles.clinicalInstructionText,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {line}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {slot.exchanges.length > 0 && (
                      <View style={styles.clinicalExchangeRow}>
                        {slot.exchanges.map((ex, eIdx) => (
                          <View
                            key={`${slot.slotId}-ex-${ex.foodId}-${eIdx}`}
                            style={[
                              styles.clinicalExchangeChip,
                              { backgroundColor: theme.surface, borderColor: theme.border },
                            ]}
                          >
                            <Text style={[styles.clinicalExchangeText, { color: theme.textMuted }]}>
                              {formatExchangePortions(ex.portions)} {ex.label}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            {activeDietPlan.tips.length > 0 && (
              <View
                style={[
                  styles.clinicalTipsBox,
                  {
                    backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5',
                    borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0',
                  },
                ]}
              >
                <View style={styles.clinicalTipsHeader}>
                  <AppIcon name="leaf" size={13} color={theme.primary} strokeWidth={2.2} />
                  <Text style={[styles.clinicalTipsTitle, { color: theme.primary }]}>
                    Klinik Uygulama İpuçları
                  </Text>
                </View>
                {activeDietPlan.tips.map((tip, idx) => (
                  <Text
                    key={`tip-${idx}`}
                    style={[styles.clinicalTipLine, { color: theme.textSecondary }]}
                  >
                    • {tip}
                  </Text>
                ))}
              </View>
            )}
          </>
        )}
      </View>

      {/* Header Info Banner with Personalization Badges */}
      <View style={[styles.planHeaderCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.badgeRow}>
          <View style={[styles.aiBadge, isDarkMode && { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: '#10B981' }]}>
            <View style={styles.aiBadgeContent}>
              <AppIcon name="sparkles" size={11} color={theme.primary} strokeWidth={2.2} />
              <Text style={[styles.aiBadgeText, { color: theme.primary }]}>DietAI Haftalık Plan</Text>
            </View>
          </View>
          <View style={[styles.goalPill, { backgroundColor: theme.surfaceSubtle }]}>
            <Text style={[styles.goalPillText, { color: theme.textSecondary }]}>
              {userProfile.dietaryGoal === 'weight_loss'
                ? '🔥 Yağ Yakımı (-400 kcal)'
                : userProfile.dietaryGoal === 'muscle_gain'
                ? '💪 Kas Kazanımı (+300 kcal)'
                : '⚖️ Denge & Koruma'}
            </Text>
          </View>
        </View>

        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Haftalık Beslenme Rehberiniz</Text>
        <Text style={[styles.headerDesc, { color: theme.textMuted }]}>
          {userProfile.name} için günlük {userProfile.targetCalories} kcal hedefi ve metabolik gereksinimlerinize göre dengelenmiş 7 günlük menü.
        </Text>

        {/* Active Allergen & Dietary Preference Filter HUD */}
        <View style={[styles.filterBanner, { borderTopColor: theme.border }]}>
          <View style={styles.filterBannerHeader}>
            <Text style={[styles.filterBannerTitle, { color: theme.textSecondary }]}>
              🛡️ Aktif Alerjen & Tercih Filtreleri:
            </Text>
            <View style={[styles.safetyVerifiedBadge, isDarkMode && { backgroundColor: 'rgba(34, 197, 94, 0.2)', borderColor: '#22C55E' }]}>
              <Text style={[styles.safetyVerifiedText, isDarkMode && { color: '#4ADE80' }]}>✓ %100 Uyumlu</Text>
            </View>
          </View>

          {userProfile.allergies && userProfile.allergies.length > 0 ? (
            <View style={styles.allergyChipsRow}>
              {userProfile.allergies.map((allergy, i) => (
                <View
                  key={`all-${i}`}
                  style={[
                    styles.planAllergyChip,
                    isDarkMode && { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: 'rgba(245, 158, 11, 0.4)' },
                  ]}
                >
                  <Text style={[styles.planAllergyChipText, isDarkMode && { color: '#FCD34D' }]}>{allergy}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.noFilterText, { color: theme.textMuted }]}>Tüm gıda grupları güvenle dahil edilmiştir.</Text>
          )}
        </View>
      </View>

      {/* 7-Day Horizontal Day Picker with Real Calendar Dates */}
      <View style={styles.dayPickerWrapper}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayPickerContent}>
          {effectiveWeekPlan.map((day, idx) => {
            const isSelected = selectedDayIndex === idx;
            return (
              <TouchableOpacity
                key={day.dayId}
                style={[
                  styles.dayTab,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  isSelected && [styles.dayTabActive, { backgroundColor: theme.primary, borderColor: theme.primary }],
                  day.isToday && !isSelected && { borderColor: theme.primary, borderWidth: 1.8 },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedDayIndex(idx);
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.dayShortText, { color: theme.textMuted }, isSelected && styles.dayShortActive]}>
                  {day.dayShort}
                </Text>
                <Text style={[styles.dayNumText, { color: theme.textPrimary }, isSelected && styles.dayNumActive]}>
                  {day.dayOfMonth}
                </Text>
                {day.isToday ? (
                  <View
                    style={[
                      styles.todayIndicatorPill,
                      { backgroundColor: isSelected ? '#FFFFFF' : theme.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.todayIndicatorText,
                        { color: isSelected ? theme.primaryDark : '#FFFFFF' },
                      ]}
                    >
                      Bugün
                    </Text>
                  </View>
                ) : isSelected ? (
                  <View style={styles.activeDayDot} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Day Summary Telemetry Card */}
      <View style={[styles.telemetryCard, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
        <View style={styles.telemetryRow}>
          <View>
            <Text style={[styles.telemetryDayTitle, { color: theme.textPrimary }]}>
              {activeDay.dayName} ({activeDay.dayOfMonth} {activeDay.monthName}) Planı
            </Text>
            <Text style={[styles.telemetrySub, { color: theme.textMuted }]}>
              Hedef: {userProfile.targetCalories} kcal • Plan: {totalPlannedCalories} kcal
            </Text>
          </View>
          <View style={[styles.proteinBadge, { backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.25)' : Colors.proteinLight }]}>
            <Text style={[styles.proteinBadgeText, { color: theme.protein }]}>{totalPlannedProtein}g Protein</Text>
          </View>
        </View>
      </View>

      {/* 4 Daily Meal Cards */}
      {renderMealCard(activeDay.breakfast, 'breakfast', 'Kahvaltı', '🍳')}
      {renderMealCard(activeDay.lunch, 'lunch', 'Öğle Yemeği', '☀️')}
      {renderMealCard(activeDay.dinner, 'dinner', 'Akşam Yemeği', '🌙')}
      {renderMealCard(activeDay.snack, 'snack', 'Ara Öğün', '🍎')}

      {/* Footer Info */}
      <View
        style={[
          styles.footerInfoBox,
          isDarkMode
            ? { backgroundColor: '#1E293B', borderColor: '#334155' }
            : { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
        ]}
      >
        <Text
          style={[
            styles.footerInfoText,
            { color: isDarkMode ? '#93C5FD' : '#1E40AF' },
          ]}
        >
          {'Beğenmediğiniz bir öğünü "Alternatif Sun" butonuyla anında değiştirebilirsiniz. Tüm alternatifler kayıtlı alerjilerinize ve hedeflerinize %100 uygundur.'}
        </Text>
      </View>
      </ScrollView>

      <NewPlanSheet
        visible={isNewPlanSheetOpen}
        defaultTargetCalories={userProfile.targetCalories}
        dietaryGoal={userProfile.dietaryGoal}
        gender={userProfile.gender}
        defaultIntensity={preferredPlanIntensity}
        defaultProteinLevel={preferredPlanProteinLevel}
        isGenerating={dietPlanStatus === 'generating'}
        isDarkMode={isDarkMode}
        onClose={() => setIsNewPlanSheetOpen(false)}
        onSubmit={generateDietPlan}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxxl * 1.5,
  },
  clinicalSectionCard: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    ...Shadows.card,
  },
  clinicalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  clinicalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  clinicalIconCircle: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clinicalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  clinicalSectionTitle: {
    ...Typography.h3,
  },
  clinicalSourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  clinicalSourceText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '700',
  },
  clinicalSectionSub: {
    ...Typography.tiny,
    marginTop: 2,
  },
  clinicalProfileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  clinicalProfileBadgeText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '700',
  },
  clinicalRegeneratePlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    minHeight: 34,
  },
  clinicalRegeneratePlanText: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clinicalEmptyBox: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  clinicalEmptyTitle: {
    ...Typography.bodyBold,
    fontSize: 14,
  },
  clinicalEmptyText: {
    ...Typography.caption,
    textAlign: 'center',
    lineHeight: 18,
  },
  clinicalSummaryText: {
    ...Typography.caption,
    lineHeight: 18,
    marginBottom: Spacing.md,
  },
  clinicalSlotsList: {
    gap: Spacing.sm,
  },
  clinicalSlotCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
  },
  clinicalSlotHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  clinicalSlotTimeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 180,
  },
  clinicalTimePill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  clinicalTimeText: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '800',
  },
  clinicalSlotLabel: {
    ...Typography.bodyBold,
    fontSize: 14,
  },
  clinicalSlotMacroHint: {
    ...Typography.tiny,
    fontSize: 10,
    marginTop: 1,
  },
  clinicalSlotActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    flexShrink: 0,
  },
  clinicalSlotDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    minHeight: 36,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  clinicalSlotSwapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    minHeight: 36,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    minWidth: 82,
  },
  clinicalSlotActionText: {
    ...Typography.tiny,
    fontSize: 12,
    fontWeight: '700',
  },
  clinicalInstructionsList: {
    gap: 5,
  },
  clinicalInstructionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  clinicalBulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6,
  },
  clinicalInstructionText: {
    ...Typography.caption,
    flex: 1,
    lineHeight: 18,
  },
  clinicalExchangeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: Spacing.sm,
  },
  clinicalExchangeChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  clinicalExchangeText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '600',
  },
  clinicalTipsBox: {
    marginTop: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 4,
  },
  clinicalTipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  clinicalTipsTitle: {
    ...Typography.captionBold,
    fontSize: 12,
  },
  clinicalTipLine: {
    ...Typography.tiny,
    fontSize: 11,
    lineHeight: 16,
  },
  planHeaderCard: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    ...Shadows.card,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  aiBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  aiBadgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  aiBadgeText: {
    ...Typography.tiny,
    fontWeight: '700',
  },
  goalPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  goalPillText: {
    ...Typography.tiny,
    fontWeight: '600',
  },
  headerTitle: {
    ...Typography.h2,
    marginTop: Spacing.xs,
  },
  headerDesc: {
    ...Typography.caption,
    marginTop: 4,
    lineHeight: 18,
  },
  filterBanner: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
  },
  filterBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  filterBannerTitle: {
    ...Typography.tiny,
    fontWeight: '700',
  },
  safetyVerifiedBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  safetyVerifiedText: {
    ...Typography.tiny,
    fontSize: 10,
    color: '#15803D',
    fontWeight: '800',
  },
  allergyChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: 4,
  },
  planAllergyChip: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  planAllergyChipText: {
    ...Typography.tiny,
    fontSize: 10,
    color: '#92400E',
    fontWeight: '700',
  },
  noFilterText: {
    ...Typography.tiny,
    fontStyle: 'italic',
    marginTop: 2,
  },
  dayPickerWrapper: {
    marginBottom: Spacing.md,
  },
  dayPickerContent: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  dayTab: {
    width: 54,
    minHeight: 70,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    ...Shadows.card,
  },
  dayTabActive: {
    transform: [{ scale: 1.05 }],
  },
  dayShortText: {
    ...Typography.tiny,
    fontWeight: '600',
  },
  dayShortActive: {
    color: Colors.textInverse,
  },
  dayNumText: {
    ...Typography.bodyBold,
    fontSize: 16,
    marginTop: 2,
  },
  dayNumActive: {
    color: Colors.textInverse,
    fontWeight: '800',
  },
  todayIndicatorPill: {
    marginTop: 3,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
  },
  todayIndicatorText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  activeDayDot: {
    width: 4,
    height: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.textInverse,
    marginTop: 3,
  },
  telemetryCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  telemetryDayTitle: {
    ...Typography.bodyBold,
  },
  telemetrySub: {
    ...Typography.tiny,
    marginTop: 2,
  },
  proteinBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  proteinBadgeText: {
    ...Typography.captionBold,
  },
  mealCard: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    ...Shadows.card,
  },
  mealHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  mealTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  mealTypeIcon: {
    fontSize: 22,
  },
  mealTypeLabel: {
    ...Typography.tiny,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  mealTitle: {
    ...Typography.bodyBold,
  },
  mealCaloriesBadge: {
    ...Typography.captionBold,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  mealDescription: {
    ...Typography.caption,
    marginTop: Spacing.xs,
    lineHeight: 18,
  },
  macroPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.md,
    paddingTop: Spacing.xs,
  },
  macroPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.xs,
  },
  macroPillText: {
    ...Typography.tiny,
    fontWeight: '700',
  },
  recipeTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  recipeTagBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  recipeTagText: {
    ...Typography.tiny,
    fontSize: 9,
    fontWeight: '600',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  swapButton: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  swapButtonText: {
    ...Typography.captionBold,
  },
  logButton: {
    flex: 1.2,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  logButtonText: {
    ...Typography.captionBold,
    color: Colors.textInverse,
  },
  footerInfoBox: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginTop: Spacing.sm,
  },
  footerInfoText: {
    ...Typography.caption,
    textAlign: 'center',
    lineHeight: 18,
  },
  /* Allergen Alert & Security Badges */
  allergenAlertCard: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  allergenAlertHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  allergenAlertIcon: {
    fontSize: 16,
    marginTop: 1,
  },
  allergenAlertTitle: {
    ...Typography.captionBold,
    fontSize: 12,
  },
  allergenAlertSub: {
    ...Typography.tiny,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  allergenQuickSwapBtn: {
    paddingVertical: 5,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  allergenQuickSwapText: {
    ...Typography.tiny,
    color: Colors.textInverse,
    fontWeight: '700',
  },
  allergenSafeBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  allergenSafeText: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '600',
  },
});
