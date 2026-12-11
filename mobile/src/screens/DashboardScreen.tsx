import React, { useState, useMemo, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../constants/theme';
import { DietPlanSlotId, LoggedMealItem, MealType } from '../types';
import { useDietStore } from '../store/useDietStore';
import { apiService } from '../services/api';
import { secureStorage } from '../services/secureStorage';
import {
  useLiveToday,
  formatTurkishShortDate,
  formatTurkishWeekdayShort,
} from '../utils/dateUtils';
import { AppIcon } from '../components/common/AppIcon';
import { TabKey } from '../components/common/TabBar';
import { CalorieRing } from '../components/dashboard/CalorieRing';
import { MacroBar } from '../components/dashboard/MacroBar';
import { MealSection } from '../components/dashboard/MealSection';
import { EditPortionModal } from '../components/nutrition/EditPortionModal';
import { FoodAnalysisModal } from '../components/nutrition/FoodAnalysisModal';
import { RecipeBuilderModal } from '../components/nutrition/RecipeBuilderModal';
import { FoodSearchModal } from '../components/nutrition/FoodSearchModal';
import {
  TodayPlanHero,
  PlanTimeline,
  PlanVsActualCard,
  NewPlanSheet,
  ActualDetailsDrawer,
  getHighlightedSlotId,
  ChevronIcon,
} from '../components/plan';
import { AnalyticsScreen } from './AnalyticsScreen';

export interface DashboardScreenProps {
  onNavigate?: (tab: TabKey) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({ onNavigate }) => {
  const userProfile = useDietStore((state) => state.userProfile);
  const todayMeals = useDietStore((state) => state.todayMeals);
  const waterIntakeMl = useDietStore((state) => state.waterIntakeMl);
  const streakDays = useDietStore((state) => state.streakDays);
  const dailyHistory = useDietStore((state) => state.dailyHistory);
  const pendingAnalysis = useDietStore((state) => state.pendingAnalysis);
  const clearPendingAnalysis = useDietStore((state) => state.clearPendingAnalysis);
  const addWater = useDietStore((state) => state.addWater);
  const addMeal = useDietStore((state) => state.addMeal);
  const updateMeal = useDietStore((state) => state.updateMeal);
  const removeMeal = useDietStore((state) => state.removeMeal);
  const setTodayMeals = useDietStore((state) => state.setTodayMeals);
  const getDailySummary = useDietStore((state) => state.getDailySummary);
  const useMockData = useDietStore((state) => state.useMockData);
  const isDarkMode = useDietStore((state) => state.isDarkMode);

  // Daily Diet Plan store bindings
  const activeDietPlan = useDietStore((state) => state.activeDietPlan);
  const dietPlanStatus = useDietStore((state) => state.dietPlanStatus);
  const regeneratingSlotId = useDietStore((state) => state.regeneratingSlotId);
  const planCompletions = useDietStore((state) => state.planCompletions);
  const generateDietPlan = useDietStore((state) => state.generateDietPlan);
  const regeneratePlanSlot = useDietStore((state) => state.regeneratePlanSlot);
  const markSlotEaten = useDietStore((state) => state.markSlotEaten);
  const unmarkSlotEaten = useDietStore((state) => state.unmarkSlotEaten);
  const setPendingChatPrompt = useDietStore((state) => state.setPendingChatPrompt);
  const syncActiveDietPlan = useDietStore((state) => state.syncActiveDietPlan);
  const preferredPlanIntensity = useDietStore((state) => state.preferredPlanIntensity);
  const preferredPlanProteinLevel = useDietStore((state) => state.preferredPlanProteinLevel);

  const { now, todayDate, todayKey } = useLiveToday();
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const summary = getDailySummary();
  const isCalorieTargetReached = summary.calorieProgressPercent >= 100;

  const [activeSegment, setActiveSegment] = useState<'today' | 'analytics'>('today');
  const [selectedMealForEdit, setSelectedMealForEdit] = useState<LoggedMealItem | null>(
    null
  );
  const [isPendingModalOpen, setIsPendingModalOpen] = useState(false);
  const [isRecipeBuilderOpen, setIsRecipeBuilderOpen] = useState(false);
  const [isFoodSearchOpen, setIsFoodSearchOpen] = useState(false);
  const [isNewPlanSheetOpen, setIsNewPlanSheetOpen] = useState(false);
  const [isLoggedMealsExpanded, setIsLoggedMealsExpanded] = useState(false);

  const todayCompletions = useMemo(
    () => planCompletions[todayKey] ?? {},
    [planCompletions, todayKey]
  );

  const highlightedSlotId = useMemo(
    () => getHighlightedSlotId(activeDietPlan, todayCompletions, now),
    [activeDietPlan, todayCompletions, now]
  );

  const compactDateLabel = useMemo(
    () => `${formatTurkishShortDate(todayDate)} ${formatTurkishWeekdayShort(todayDate)}`,
    [todayDate]
  );

  // Trigger milestone haptic celebration when calorie target is reached
  useEffect(() => {
    if (isCalorieTargetReached) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [isCalorieTargetReached]);

  // Best-effort PostgreSQL meal & active plan hydration on mount when logged in & live
  useEffect(() => {
    if (useMockData) return;
    let mounted = true;

    (async () => {
      try {
        const token = await secureStorage.getAuthToken();
        if (!token || !mounted) return;

        syncActiveDietPlan().catch(() => {});

        const remoteMeals = await apiService.getTodayMeals();
        if (!mounted || remoteMeals.length === 0) return;

        const existing = useDietStore.getState().todayMeals;
        const existingBackendIds = new Set(
          existing
            .map((m) => m.backendMealId)
            .filter((id): id is number => typeof id === 'number')
        );
        const newFromServer = remoteMeals.filter(
          (m) => m.backendMealId !== undefined && !existingBackendIds.has(m.backendMealId)
        );
        if (newFromServer.length > 0) {
          setTodayMeals([...newFromServer, ...existing]);
        }
      } catch {
        // Non-blocking: local Zustand meals remain authoritative offline
      }
    })();

    return () => {
      mounted = false;
    };
  }, [useMockData, setTodayMeals, syncActiveDietPlan]);

  const handleRegenerateSlot = async (slotId: DietPlanSlotId) => {
    if (regeneratingSlotId) return;
    await regeneratePlanSlot(slotId);
  };

  const handleAskConsultant = (customPrompt?: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPendingChatPrompt(customPrompt ?? 'Bugünkü planımı değerlendirir misin?');
    onNavigate?.('chat');
  };

  const handleWaterAdjust = (amountMl: number) => {
    const nextMl = waterIntakeMl + amountMl;
    if (amountMl > 0 && nextMl >= userProfile.waterGoalMl && waterIntakeMl < userProfile.waterGoalMl) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    addWater(amountMl);
  };

  const handleDeleteMeal = (mealId: string) => {
    const target = todayMeals.find((m) => m.id === mealId);
    removeMeal(mealId);
    if (target?.backendMealId && !useDietStore.getState().useMockData) {
      apiService.deleteMealLog(target.backendMealId).catch(() => {});
    }
  };

  const handleQuickAdd = (mealType: MealType) => {
    const presets: Record<
      MealType,
      {
        name: string;
        portionGrams: number;
        calories: number;
        proteinGrams: number;
        carbsGrams: number;
        fatGrams: number;
        fiberGrams: number;
        allergens?: string[];
      }
    > = {
      breakfast: {
        name: 'Lor Peynirli Yumurta & Zeytin',
        portionGrams: 180,
        calories: 320,
        proteinGrams: 22,
        carbsGrams: 6,
        fatGrams: 18,
        fiberGrams: 1.8,
        allergens: ['Yumurta', 'Laktoz'],
      },
      lunch: {
        name: 'Zeytinyağlı Kinoa & Somon',
        portionGrams: 260,
        calories: 490,
        proteinGrams: 35,
        carbsGrams: 30,
        fatGrams: 20,
        fiberGrams: 5.2,
        allergens: ['Deniz Ürünleri'],
      },
      dinner: {
        name: 'Mercimek Çorbası & Izgara Köfte',
        portionGrams: 310,
        calories: 520,
        proteinGrams: 38,
        carbsGrams: 32,
        fatGrams: 19,
        fiberGrams: 6.4,
        allergens: ['Gluten'],
      },
      snack: {
        name: 'Yeşil Elma & Fıstık Ezmesi',
        portionGrams: 140,
        calories: 190,
        proteinGrams: 6,
        carbsGrams: 24,
        fatGrams: 8,
        fiberGrams: 4.5,
        allergens: ['Fındık / Fıstık'],
      },
    };

    const preset = presets[mealType];
    const mealPayload = {
      name: preset.name,
      mealType,
      portionGrams: preset.portionGrams,
      calories: preset.calories,
      proteinGrams: preset.proteinGrams,
      carbsGrams: preset.carbsGrams,
      fatGrams: preset.fatGrams,
      fiberGrams: preset.fiberGrams,
      allergens: preset.allergens,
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
  };

  const waterPercent =
    userProfile.waterGoalMl > 0
      ? Math.min(100, Math.round((waterIntakeMl / userProfile.waterGoalMl) * 100))
      : 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {/* Top Segment Switcher: Bugün vs Analiz */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, activeSegment === 'today' && styles.segmentBtnActive]}
          onPress={() => setActiveSegment('today')}
          activeOpacity={0.8}
        >
          <AppIcon
            name="dashboard"
            size={14}
            color={
              activeSegment === 'today'
                ? isDarkMode
                  ? theme.primary
                  : Colors.primaryDark
                : theme.textMuted
            }
          />
          <Text
            style={[
              styles.segmentText,
              activeSegment === 'today' && styles.segmentTextActive,
            ]}
          >
            Bugün
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentBtn,
            activeSegment === 'analytics' && styles.segmentBtnActive,
          ]}
          onPress={() => setActiveSegment('analytics')}
          activeOpacity={0.8}
        >
          <AppIcon
            name="layers"
            size={14}
            color={
              activeSegment === 'analytics'
                ? isDarkMode
                  ? theme.primary
                  : Colors.primaryDark
                : theme.textMuted
            }
          />
          <Text
            style={[
              styles.segmentText,
              activeSegment === 'analytics' && styles.segmentTextActive,
            ]}
          >
            Analiz
          </Text>
        </TouchableOpacity>
      </View>

      {activeSegment === 'analytics' ? (
        <AnalyticsScreen />
      ) : (
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
        >
          {/* Background Cal AI Food Analyzing Banner */}
          {pendingAnalysis.status !== 'idle' && (
            <View
              style={[
                styles.bgAnalysisCard,
                pendingAnalysis.status === 'ready' && styles.bgAnalysisCardReady,
                pendingAnalysis.status === 'failed' && styles.bgAnalysisCardFailed,
              ]}
            >
              <View style={styles.bgAnalysisRow}>
                {pendingAnalysis.imageUri ? (
                  <Image
                    source={{ uri: pendingAnalysis.imageUri }}
                    style={styles.bgAnalysisThumb}
                  />
                ) : (
                  <View style={styles.bgAnalysisThumbPlaceholder}>
                    <AppIcon name="camera" size={20} color={theme.textMuted} />
                  </View>
                )}

                <View style={styles.bgAnalysisInfo}>
                  <View style={styles.bgStatusBadgeRow}>
                    {pendingAnalysis.status === 'analyzing' ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.primary}
                        style={{ marginRight: 6 }}
                      />
                    ) : pendingAnalysis.status === 'failed' ? (
                      <View style={{ marginRight: 5 }}>
                        <AppIcon
                          name="alert"
                          size={13}
                          color={isDarkMode ? '#FCA5A5' : Colors.danger}
                        />
                      </View>
                    ) : (
                      <View style={{ marginRight: 5 }}>
                        <AppIcon name="sparkles" size={13} color={theme.primary} />
                      </View>
                    )}
                    <Text
                      style={[
                        styles.bgAnalysisBadgeText,
                        pendingAnalysis.status === 'failed' && {
                          color: isDarkMode ? '#FCA5A5' : Colors.danger,
                        },
                      ]}
                    >
                      {pendingAnalysis.status === 'analyzing'
                        ? 'ARKA PLANDA ANALİZ EDİLİYOR...'
                        : pendingAnalysis.status === 'failed'
                        ? 'ANALİZ BAŞARISIZ'
                        : 'YAPAY ZEKA ANALİZİ TAMAMLANDI'}
                    </Text>
                  </View>

                  <Text style={styles.bgAnalysisTitle} numberOfLines={1}>
                    {pendingAnalysis.status === 'analyzing'
                      ? 'Tabağınızdaki besinler hesaplanıyor'
                      : pendingAnalysis.status === 'failed'
                      ? 'Tabak analizi tamamlanamadı'
                      : pendingAnalysis.plateName
                      ? pendingAnalysis.plateName
                      : pendingAnalysis.detectedFoods &&
                        pendingAnalysis.detectedFoods.length > 0
                      ? pendingAnalysis.detectedFoods.map((f) => f.foodName).join(' + ')
                      : 'Izgara Tavuk Göğsü + Kinoa Salatası'}
                  </Text>

                  <Text style={styles.bgAnalysisSub}>
                    {pendingAnalysis.status === 'analyzing'
                      ? 'Beklemeden günlüğünüzde gezinmeye devam edebilirsiniz.'
                      : pendingAnalysis.status === 'failed'
                      ? pendingAnalysis.errorMessage ||
                        'Sunucuya ulaşılamadı veya görsel işlenemedi. Tekrar deneyin.'
                      : 'Porsiyonları incelemek ve günlüğe kaydetmek için dokunun.'}
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={clearPendingAnalysis}
                  style={styles.bgDismissBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <AppIcon name="x" size={16} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              {pendingAnalysis.status === 'failed' && (
                <TouchableOpacity
                  style={styles.bgRetryButton}
                  onPress={() => {
                    clearPendingAnalysis();
                    onNavigate?.('camera');
                  }}
                  activeOpacity={0.85}
                >
                  <AppIcon name="refresh" size={14} color="#FFFFFF" strokeWidth={2.4} />
                  <Text style={styles.bgReviewButtonText}>Tekrar Dene (Kamera)</Text>
                </TouchableOpacity>
              )}

              {pendingAnalysis.status === 'ready' && (
                <TouchableOpacity
                  style={styles.bgReviewButton}
                  onPress={() => {
                    const hasDetectedItems =
                      (pendingAnalysis.detectedFoods &&
                        pendingAnalysis.detectedFoods.length > 0) ||
                      Boolean(pendingAnalysis.detectedFood);
                    if (!hasDetectedItems && !useMockData) {
                      clearPendingAnalysis();
                      Alert.alert(
                        'Analiz Sonucu Alınamadı',
                        'Görselde besin tespit edilemedi veya bağlantı kesildi. Lütfen tekrar fotoğraf çekin ya da manuel arama yapın.'
                      );
                      return;
                    }
                    setIsPendingModalOpen(true);
                  }}
                  activeOpacity={0.85}
                >
                  <AppIcon name="check" size={15} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.bgReviewButtonText}>
                    Tabağı İncele & Günlüğe Onayla
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Compact Header Strip: Streak + Health Score + Today's Date */}
          <View style={styles.headerStripRow}>
            <View style={styles.streakChip}>
              <AppIcon name="flame" size={14} color={isDarkMode ? '#FCD34D' : '#D97706'} />
              <Text style={styles.streakChipText}>{streakDays} Gün</Text>
            </View>

            <View
              style={[
                styles.healthChip,
                summary.healthScore >= 80
                  ? styles.healthChipHigh
                  : summary.healthScore >= 50
                  ? styles.healthChipMid
                  : styles.healthChipLow,
              ]}
            >
              <AppIcon
                name="shield"
                size={14}
                color={
                  summary.healthScore >= 80
                    ? isDarkMode
                      ? '#6EE7B7'
                      : theme.primary
                    : summary.healthScore >= 50
                    ? isDarkMode
                      ? '#FCD34D'
                      : '#B45309'
                    : isDarkMode
                    ? '#FCA5A5'
                    : Colors.danger
                }
              />
              <Text style={styles.healthChipText} numberOfLines={1}>
                Skor {summary.healthScore}/100
              </Text>
            </View>

            <View style={styles.dateChip}>
              <AppIcon name="plan" size={13} color={theme.textMuted} />
              <Text style={styles.dateChipText} numberOfLines={1}>
                {compactDateLabel}
              </Text>
            </View>
          </View>

          {/* Bugünün Planı Hero */}
          <TodayPlanHero
            plan={activeDietPlan}
            status={dietPlanStatus}
            todayCompletions={todayCompletions}
            regeneratingSlotId={regeneratingSlotId}
            now={now}
            isDarkMode={isDarkMode}
            onMarkEaten={markSlotEaten}
            onRegenerateSlot={handleRegenerateSlot}
            onOpenNewPlan={() => setIsNewPlanSheetOpen(true)}
          />

          {/* Primary Action Row: Yeni Plan Oluştur + Danışmana Sor */}
          <View style={styles.primaryActionsRow}>
            <TouchableOpacity
              style={[
                styles.newPlanActionBtn,
                dietPlanStatus === 'generating' && styles.newPlanActionBtnDisabled,
              ]}
              onPress={() => {
                if (dietPlanStatus === 'generating') return;
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsNewPlanSheetOpen(true);
              }}
              disabled={dietPlanStatus === 'generating'}
              activeOpacity={0.85}
            >
              {dietPlanStatus === 'generating' ? (
                <ActivityIndicator size="small" color={theme.textInverse} />
              ) : (
                <AppIcon name="sparkles" size={16} color={theme.textInverse} />
              )}
              <Text style={styles.newPlanActionText}>
                {dietPlanStatus === 'generating' ? 'Oluşturuluyor...' : 'Yeni Plan Oluştur'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.askCoachActionBtn}
              onPress={() => handleAskConsultant()}
              activeOpacity={0.85}
            >
              <AppIcon
                name="chat"
                size={16}
                color={isDarkMode ? theme.primary : Colors.primaryDark}
              />
              <Text style={styles.askCoachActionText}>Danışmana Sor</Text>
            </TouchableOpacity>
          </View>

          {/* SECTION 1 — Yapman Gerekenler (6-Slot Plan Timeline) */}
          {activeDietPlan && (
            <PlanTimeline
              plan={activeDietPlan}
              todayCompletions={todayCompletions}
              highlightedSlotId={highlightedSlotId}
              regeneratingSlotId={regeneratingSlotId}
              isDarkMode={isDarkMode}
              defaultExpanded={false}
              onMarkEaten={markSlotEaten}
              onUnmarkEaten={unmarkSlotEaten}
              onRegenerateSlot={handleRegenerateSlot}
            />
          )}

          {/* Plan vs Actual Comparison Card */}
          {activeDietPlan && (
            <PlanVsActualCard
              plan={activeDietPlan}
              todayMeals={todayMeals}
              todayCompletions={todayCompletions}
              isDarkMode={isDarkMode}
              defaultExpanded={false}
              onAskDietitian={(prompt) => handleAskConsultant(prompt)}
            />
          )}

          {/* SECTION 2 — Yaptıkların (Actual Logged Intake) */}
          <View style={styles.sectionDividerRow}>
            <View style={styles.sectionDividerLine} />
            <Text style={styles.sectionDividerLabel}>YAPTIKLARIN</Text>
            <View style={styles.sectionDividerLine} />
          </View>

          {/* Compact Actual Summary Card: CalorieRing + MacroBars + Compact Water Row + Collapsible Details */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View>
                <View style={styles.actualEyebrowRow}>
                  <AppIcon name="dashboard" size={13} color={Colors.calories} />
                  <Text style={styles.actualEyebrowText}>GERÇEKLEŞEN ALIM</Text>
                </View>
                <Text style={styles.cardTitle}>Kalori, Makro & Su</Text>
                <Text style={styles.cardSubtitle}>
                  Kalan: {summary.remainingCalories} kcal • Hedef: {userProfile.targetCalories} kcal
                </Text>
                {activeDietPlan &&
                  Math.round(activeDietPlan.targetKcal) !==
                    Math.round(userProfile.targetCalories) && (
                    <Text style={styles.planTargetDiffNote}>
                      Aktif plan hedefi: {Math.round(activeDietPlan.targetKcal)} kcal
                    </Text>
                  )}
              </View>
              <View style={styles.percentBadge}>
                <Text style={styles.percentText}>%{summary.calorieProgressPercent}</Text>
              </View>
            </View>

            {/* Calorie Ring + 3 Compact Macro Bars */}
            <View style={styles.bentoHeroRow}>
              <View style={styles.bentoRingCol}>
                <CalorieRing
                  consumedCalories={summary.totalCalories}
                  targetCalories={userProfile.targetCalories}
                  size={128}
                  strokeWidth={11}
                  showRemainingPill={false}
                />
              </View>

              <View style={styles.bentoMacroCol}>
                <MacroBar
                  proteinGrams={summary.totalProtein}
                  targetProteinGrams={userProfile.targetProteinGrams}
                  carbsGrams={summary.totalCarbs}
                  targetCarbsGrams={userProfile.targetCarbsGrams}
                  fatGrams={summary.totalFat}
                  targetFatGrams={userProfile.targetFatGrams}
                  hideTitle={true}
                  compact={true}
                />
              </View>
            </View>

            {/* Metric Strip */}
            <View style={styles.metricRow}>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue}>{summary.totalCalories}</Text>
                <Text style={styles.metricLabel}>Alınan</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.metricItem}>
                <Text style={[styles.metricValue, { color: theme.primary }]}>
                  {summary.remainingCalories}
                </Text>
                <Text style={styles.metricLabel}>Kalan</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.metricItem}>
                <Text style={styles.metricValue}>{userProfile.targetCalories}</Text>
                <Text style={styles.metricLabel}>Hedef</Text>
              </View>
            </View>

            {/* Compact Water Tracker Row */}
            <View style={styles.compactWaterBox}>
              <View style={styles.compactWaterTop}>
                <View style={styles.compactWaterLabelGroup}>
                  <AppIcon name="droplet" size={15} color={Colors.water} />
                  <Text style={styles.compactWaterTitle}>Su</Text>
                  <Text style={styles.compactWaterAmount}>
                    {waterIntakeMl.toLocaleString('tr-TR')} /{' '}
                    {userProfile.waterGoalMl.toLocaleString('tr-TR')} ml
                  </Text>
                </View>

                <View style={styles.compactWaterActions}>
                  <TouchableOpacity
                    style={styles.waterBtnPrimary}
                    onPress={() => handleWaterAdjust(250)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.waterBtnPrimaryText}>+250</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.waterBtnSecondary}
                    onPress={() => handleWaterAdjust(500)}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.waterBtnSecondaryText}>+500</Text>
                  </TouchableOpacity>
                  {waterIntakeMl > 0 && (
                    <TouchableOpacity
                      style={styles.waterUndoBtn}
                      onPress={() => handleWaterAdjust(-250)}
                      activeOpacity={0.75}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.waterUndoText}>-250</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.waterTrackBar}>
                <View style={[styles.waterProgressBar, { width: `${waterPercent}%` }]} />
              </View>
            </View>

            {/* Collapsible Details: Micronutrients & Weekly Trend */}
            <ActualDetailsDrawer
              totalFiber={summary.totalFiber}
              totalSugar={summary.totalSugar}
              totalSodium={summary.totalSodium}
              todayCalories={summary.totalCalories}
              targetCalories={userProfile.targetCalories}
              dailyHistory={dailyHistory}
              todayDate={todayDate}
              isDarkMode={isDarkMode}
              onOpenAnalytics={() => setActiveSegment('analytics')}
            />
          </View>

          {/* Logged Meals Card (Collapsible, default collapsed) */}
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.mealsHeaderRow}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsLoggedMealsExpanded((prev) => !prev);
              }}
              activeOpacity={0.78}
            >
              <View style={styles.mealsTitleGroup}>
                <Text style={styles.sectionTitle}>Bugün Tüketilen Öğünler</Text>
                <Text style={styles.mealsSubtitleText}>
                  {todayMeals.length} kayıtlı öğün • {summary.totalCalories} kcal
                  {isLoggedMealsExpanded ? ' • Düzenlemek için dokun' : ''}
                </Text>
              </View>

              <View style={styles.mealsTogglePill}>
                <Text style={styles.mealsToggleText}>
                  {isLoggedMealsExpanded ? 'Gizle' : 'Göster'}
                </Text>
                <ChevronIcon
                  size={15}
                  color={isDarkMode ? theme.primary : Colors.primaryDark}
                  direction={isLoggedMealsExpanded ? 'up' : 'down'}
                />
              </View>
            </TouchableOpacity>

            <View
              style={[
                styles.headerButtonsRow,
                isLoggedMealsExpanded && styles.headerButtonsRowExpanded,
              ]}
            >
              <TouchableOpacity
                style={styles.foodSearchBtn}
                onPress={() => setIsFoodSearchOpen(true)}
                activeOpacity={0.8}
              >
                <AppIcon name="search" size={12} color={theme.textInverse} />
                <Text style={styles.foodSearchBtnText}>Yemek Ara</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.recipeBuilderBtn}
                onPress={() => setIsRecipeBuilderOpen(true)}
                activeOpacity={0.8}
              >
                <AppIcon
                  name="plus"
                  size={12}
                  color={isDarkMode ? theme.primary : Colors.primaryDark}
                />
                <Text style={styles.recipeBuilderBtnText}>Tarif</Text>
              </TouchableOpacity>
            </View>

            {isLoggedMealsExpanded && (
              <>
                <MealSection
                  title="Kahvaltı"
                  mealType="breakfast"
                  meals={todayMeals.filter((m) => m.mealType === 'breakfast')}
                  onDeleteMeal={handleDeleteMeal}
                  onQuickAdd={handleQuickAdd}
                  onEditMeal={setSelectedMealForEdit}
                />

                <MealSection
                  title="Öğle Yemeği"
                  mealType="lunch"
                  meals={todayMeals.filter((m) => m.mealType === 'lunch')}
                  onDeleteMeal={handleDeleteMeal}
                  onQuickAdd={handleQuickAdd}
                  onEditMeal={setSelectedMealForEdit}
                />

                <MealSection
                  title="Akşam Yemeği"
                  mealType="dinner"
                  meals={todayMeals.filter((m) => m.mealType === 'dinner')}
                  onDeleteMeal={handleDeleteMeal}
                  onQuickAdd={handleQuickAdd}
                  onEditMeal={setSelectedMealForEdit}
                />

                <MealSection
                  title="Ara Öğün"
                  mealType="snack"
                  meals={todayMeals.filter((m) => m.mealType === 'snack')}
                  onDeleteMeal={handleDeleteMeal}
                  onQuickAdd={handleQuickAdd}
                  onEditMeal={setSelectedMealForEdit}
                />
              </>
            )}
          </View>
        </ScrollView>
      )}

      {/* New Daily Diet Plan Modal Sheet */}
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

      {/* Edit Portion Modal */}
      {selectedMealForEdit && (
        <EditPortionModal
          visible={Boolean(selectedMealForEdit)}
          meal={selectedMealForEdit}
          onClose={() => setSelectedMealForEdit(null)}
          onSave={(updatedMeal) => {
            updateMeal(updatedMeal.id, updatedMeal);
            setSelectedMealForEdit(null);
          }}
        />
      )}

      {/* Background Cal AI Analysis Review Modal */}
      {isPendingModalOpen && pendingAnalysis.status === 'ready' && (
        <FoodAnalysisModal
          visible={isPendingModalOpen}
          imageUri={pendingAnalysis.imageUri ?? null}
          plateName={pendingAnalysis.plateName}
          detectedFood={pendingAnalysis.detectedFood}
          detectedFoods={pendingAnalysis.detectedFoods}
          onClose={() => {
            setIsPendingModalOpen(false);
            clearPendingAnalysis();
          }}
          onAskDietitian={() => onNavigate?.('chat')}
        />
      )}

      {/* Recipe Builder Modal */}
      {isRecipeBuilderOpen && (
        <RecipeBuilderModal
          visible={isRecipeBuilderOpen}
          onClose={() => setIsRecipeBuilderOpen(false)}
        />
      )}

      {/* Food Search Modal */}
      {isFoodSearchOpen && (
        <FoodSearchModal
          visible={isFoodSearchOpen}
          onClose={() => setIsFoodSearchOpen(false)}
        />
      )}
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    container: {
      padding: Spacing.lg,
      paddingBottom: Spacing.xl * 2,
    },
    segmentContainer: {
      flexDirection: 'row',
      backgroundColor: theme.surfaceSubtle,
      marginHorizontal: Spacing.lg,
      marginTop: Spacing.sm,
      marginBottom: Spacing.xs,
      padding: 4,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.border,
    },
    segmentBtn: {
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      paddingVertical: Spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: BorderRadius.full,
    },
    segmentBtnActive: {
      backgroundColor: theme.surface,
      ...Shadows.soft,
    },
    segmentText: {
      ...Typography.captionBold,
      color: theme.textMuted,
    },
    segmentTextActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    headerStripRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
      marginBottom: Spacing.md,
    },
    streakChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDarkMode ? '#1E293B' : '#FEF3C7',
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: isDarkMode ? '#334155' : '#FDE68A',
    },
    streakChipText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? '#FCD34D' : '#92400E',
    },
    healthChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
    },
    healthChipHigh: {
      backgroundColor: isDarkMode ? '#064E3B' : '#ECFDF5',
      borderColor: isDarkMode ? '#047857' : '#A7F3D0',
    },
    healthChipMid: {
      backgroundColor: isDarkMode ? '#78350F' : '#FFFBEB',
      borderColor: isDarkMode ? '#B45309' : '#FDE68A',
    },
    healthChipLow: {
      backgroundColor: isDarkMode ? '#7F1D1D' : '#FEF2F2',
      borderColor: isDarkMode ? '#B91C1C' : '#FECACA',
    },
    healthChipText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: theme.textPrimary,
    },
    dateChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.surface,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.border,
    },
    dateChipText: {
      ...Typography.tiny,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    primaryActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      marginBottom: Spacing.md,
    },
    newPlanActionBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: theme.primary,
      paddingVertical: Spacing.sm + 4,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.lg,
      ...Shadows.glow,
    },
    newPlanActionBtnDisabled: {
      opacity: 0.65,
    },
    newPlanActionText: {
      ...Typography.captionBold,
      fontSize: 13,
      color: theme.textInverse,
    },
    askCoachActionBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryMuted,
      paddingVertical: Spacing.sm + 4,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: isDarkMode ? '#047857' : '#A7F3D0',
    },
    askCoachActionText: {
      ...Typography.captionBold,
      fontSize: 13,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    sectionDividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      marginTop: Spacing.xs,
      marginBottom: Spacing.md,
    },
    sectionDividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: theme.border,
    },
    sectionDividerLabel: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      color: theme.textMuted,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.lg,
      marginBottom: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
      ...Shadows.card,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: Spacing.sm,
    },
    actualEyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 3,
    },
    actualEyebrowText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: Colors.calories,
    },
    cardTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    cardSubtitle: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
    },
    planTargetDiffNote: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
      marginTop: 2,
    },
    percentBadge: {
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
    },
    percentText: {
      ...Typography.captionBold,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    bentoHeroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: Spacing.xs,
    },
    bentoRingCol: {
      width: 128,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bentoMacroCol: {
      flex: 1,
      paddingLeft: Spacing.md,
      justifyContent: 'center',
    },
    metricRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: Spacing.md,
      paddingTop: Spacing.md,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    metricItem: {
      flex: 1,
      alignItems: 'center',
    },
    metricValue: {
      ...Typography.h2,
      fontSize: 18,
      color: theme.textPrimary,
    },
    metricLabel: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 1,
    },
    divider: {
      width: 1,
      height: 24,
      backgroundColor: theme.border,
    },
    compactWaterBox: {
      marginTop: Spacing.md,
      paddingTop: Spacing.md,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    compactWaterTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      marginBottom: Spacing.xs + 2,
    },
    compactWaterLabelGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    compactWaterTitle: {
      ...Typography.captionBold,
      color: theme.textPrimary,
    },
    compactWaterAmount: {
      ...Typography.tiny,
      color: theme.textMuted,
      fontWeight: '600',
    },
    compactWaterActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    waterBtnPrimary: {
      backgroundColor: Colors.water,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
    },
    waterBtnPrimaryText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    waterBtnSecondary: {
      backgroundColor: isDarkMode ? '#1E293B' : Colors.waterLight,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
      borderWidth: isDarkMode ? 1 : 0,
      borderColor: isDarkMode ? '#334155' : 'transparent',
    },
    waterBtnSecondaryText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? '#38BDF8' : Colors.water,
    },
    waterUndoBtn: {
      paddingHorizontal: 4,
      paddingVertical: 4,
    },
    waterUndoText: {
      ...Typography.tiny,
      color: theme.textMuted,
      fontWeight: '600',
    },
    waterTrackBar: {
      height: 6,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.full,
      overflow: 'hidden',
    },
    waterProgressBar: {
      height: '100%',
      backgroundColor: Colors.water,
      borderRadius: BorderRadius.full,
    },
    mealsHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Spacing.sm,
      marginBottom: Spacing.sm,
    },
    mealsTitleGroup: {
      flex: 1,
    },
    mealsTogglePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      flexShrink: 0,
    },
    mealsToggleText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    sectionTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    mealsSubtitleText: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
    },
    headerButtonsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    headerButtonsRowExpanded: {
      marginBottom: Spacing.md,
    },
    foodSearchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.primary,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      ...Shadows.soft,
    },
    foodSearchBtnText: {
      ...Typography.tiny,
      color: theme.textInverse,
      fontWeight: '700',
    },
    recipeBuilderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.primary,
    },
    recipeBuilderBtnText: {
      ...Typography.tiny,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '700',
    },
    bgAnalysisCard: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.md,
      marginBottom: Spacing.md,
      borderWidth: 1.5,
      borderColor: theme.primary,
      ...Shadows.card,
    },
    bgAnalysisCardReady: {
      borderColor: '#10B981',
      backgroundColor: isDarkMode ? '#064E3B20' : '#ECFDF5',
    },
    bgAnalysisCardFailed: {
      borderColor: Colors.danger,
      backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2',
    },
    bgAnalysisRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    bgAnalysisThumb: {
      width: 48,
      height: 48,
      borderRadius: BorderRadius.md,
      marginRight: Spacing.sm,
    },
    bgAnalysisThumbPlaceholder: {
      width: 48,
      height: 48,
      borderRadius: BorderRadius.md,
      backgroundColor: theme.surfaceSubtle,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.sm,
    },
    bgAnalysisInfo: {
      flex: 1,
      marginRight: Spacing.xs,
    },
    bgStatusBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 2,
    },
    bgAnalysisBadgeText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      color: theme.primary,
      letterSpacing: 0.5,
    },
    bgAnalysisTitle: {
      ...Typography.bodyBold,
      fontSize: 13,
      color: theme.textPrimary,
    },
    bgAnalysisSub: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
      marginTop: 2,
    },
    bgDismissBtn: {
      padding: Spacing.xs,
    },
    bgReviewButton: {
      flexDirection: 'row',
      gap: 6,
      backgroundColor: '#10B981',
      borderRadius: BorderRadius.lg,
      paddingVertical: Spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: Spacing.sm,
    },
    bgRetryButton: {
      flexDirection: 'row',
      gap: 6,
      backgroundColor: Colors.danger,
      borderRadius: BorderRadius.lg,
      paddingVertical: Spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: Spacing.sm,
    },
    bgReviewButtonText: {
      ...Typography.captionBold,
      color: '#FFFFFF',
      fontWeight: '700',
    },
  });
