import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  Image,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Switch,
} from 'react-native';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import {
  DietPlan,
  DietPlanSlot,
  DietPlanSlotId,
  FoodItemDetection,
  IngredientEstimate,
  MealType,
} from '../../types';
import { MOCK_DETECTED_MEAL } from '../../constants/mockData';
import { useDietStore } from '../../store/useDietStore';
import { apiService } from '../../services/api';
import { PortionSlider } from './PortionSlider';
import { IngredientsBreakdownBox } from './IngredientsBreakdownBox';
import { AppIcon, AppIconName } from '../common/AppIcon';
import { matchUserAllergens } from '../../utils/allergenMatcher';
import { SLOT_TO_MEAL_TYPE } from '../../utils/dietPlanEngine';
import { getHighlightedSlotId } from '../plan/planUtils';
import { getLocalIsoDate } from '../../utils/dateUtils';

export interface LoggedMealPayload {
  name: string;
  portionGrams: number;
  mealType: MealType;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
  sugarGrams?: number;
  sodiumMg?: number;
  imageUrl?: string;
  allergens?: string[];
  warningMessage?: string;
}

interface FoodAnalysisModalProps {
  visible: boolean;
  imageUri: string | null;
  plateName?: string | null;
  detectedFood?: FoodItemDetection;
  detectedFoods?: FoodItemDetection[];
  onClose: () => void;
  onConfirm?: (loggedData: LoggedMealPayload) => void;
  onAskDietitian?: () => void;
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const MEAL_OPTIONS: { type: MealType; label: string; iconName: AppIconName }[] = [
  { type: 'breakfast', label: 'Kahvaltı', iconName: 'sun' },
  { type: 'lunch', label: 'Öğle', iconName: 'utensils' },
  { type: 'dinner', label: 'Akşam', iconName: 'moon' },
  { type: 'snack', label: 'Ara Öğün', iconName: 'leaf' },
];

interface AlternativeFoodChoice {
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

type DisambiguationCategory = 'protein' | 'breakfast' | 'salad' | 'grain_soup' | 'snack';

const DISAMBIGUATION_POOLS: Record<DisambiguationCategory, AlternativeFoodChoice[]> = {
  protein: [
    { name: 'Izgara Tavuk Göğsü', grams: 180, calories: 297, protein: 55.8, carbs: 0, fat: 6.5 },
    { name: 'Izgara Dana Köfte', grams: 160, calories: 336, protein: 30.0, carbs: 6, fat: 21.0 },
    { name: 'Fırın Somon Fileto', grams: 180, calories: 340, protein: 38.0, carbs: 0, fat: 20.0 },
    { name: 'Fırında Hindi Bonfile', grams: 180, calories: 260, protein: 52.0, carbs: 0, fat: 4.8 },
    { name: 'Izgara Hellim & Sebze', grams: 180, calories: 310, protein: 24.0, carbs: 8, fat: 21.0 },
  ],
  breakfast: [
    { name: 'Haşlanmış Yumurta & Beyaz Peynir', grams: 160, calories: 255, protein: 19.0, carbs: 2, fat: 18.5 },
    { name: 'Sebzeli Menemen', grams: 220, calories: 270, protein: 15.0, carbs: 11, fat: 18.0 },
    { name: 'Yulaf Lapası & Meyve', grams: 240, calories: 290, protein: 11.0, carbs: 46, fat: 6.5 },
    { name: 'Kaşarlı Tam Buğday Tost', grams: 150, calories: 345, protein: 16.0, carbs: 36, fat: 14.5 },
    { name: 'Lor Peynirli Omlet', grams: 180, calories: 265, protein: 23.0, carbs: 3, fat: 17.5 },
  ],
  salad: [
    { name: 'Akdeniz Yeşil Salata', grams: 180, calories: 120, protein: 3.5, carbs: 10, fat: 7.5 },
    { name: 'Kinoa & Mevsim Salatası', grams: 180, calories: 210, protein: 6.5, carbs: 30, fat: 7.0 },
    { name: 'Çoban Salata (Zeytinyağlı)', grams: 200, calories: 135, protein: 2.8, carbs: 11, fat: 9.0 },
    { name: 'Zeytinyağlı Sebze Yemeği', grams: 220, calories: 190, protein: 5.0, carbs: 18, fat: 11.0 },
    { name: 'Cacık / Semizotu Yoğurtlama', grams: 180, calories: 115, protein: 6.5, carbs: 8, fat: 6.0 },
  ],
  grain_soup: [
    { name: 'Mercimek Çorbası', grams: 250, calories: 175, protein: 9.5, carbs: 26, fat: 3.5 },
    { name: 'Bulgur Pilavı', grams: 160, calories: 215, protein: 6.2, carbs: 37, fat: 4.5 },
    { name: 'Pirinç Pilavı', grams: 160, calories: 245, protein: 4.2, carbs: 43, fat: 6.0 },
    { name: 'Tam Buğday Makarna', grams: 180, calories: 260, protein: 9.5, carbs: 48, fat: 3.2 },
    { name: 'Ezogelin / Sebze Çorbası', grams: 250, calories: 165, protein: 7.0, carbs: 25, fat: 3.8 },
  ],
  snack: [
    { name: 'Süzme Yoğurt & Meyve', grams: 170, calories: 165, protein: 10.5, carbs: 18, fat: 5.5 },
    { name: 'Çiğ Karışık Kuruyemiş', grams: 35, calories: 210, protein: 6.5, carbs: 7, fat: 18.0 },
    { name: 'Mevsim Meyvesi Tabağı', grams: 160, calories: 95, protein: 1.2, carbs: 23, fat: 0.4 },
    { name: 'Sade Kefir (1 Bardak)', grams: 200, calories: 115, protein: 6.8, carbs: 9, fat: 5.5 },
    { name: 'Tam Tahıllı Galeta & Peynir', grams: 80, calories: 195, protein: 9.5, carbs: 22, fat: 7.5 },
  ],
};

function getDefaultMealType(
  plan: DietPlan | null,
  todayCompletions: Partial<Record<DietPlanSlotId, string>>,
  now: Date
): MealType {
  const highlighted = getHighlightedSlotId(plan, todayCompletions, now);
  if (highlighted) {
    return SLOT_TO_MEAL_TYPE[highlighted];
  }
  const hour = now.getHours();
  if (hour < 11) return 'breakfast';
  if (hour >= 11 && hour <= 15) return 'lunch';
  if (hour >= 17 && hour <= 21) return 'dinner';
  return 'snack';
}

function getContextualAlternatives(
  item: EditablePlateItem | undefined,
  mealType: MealType
): AlternativeFoodChoice[] {
  const nameLower = (item?.foodName || '').toLocaleLowerCase('tr-TR');
  let category: DisambiguationCategory;

  if (/(yumurta|omlet|menemen|peynir|yulaf|simit|tost|börek|kahvaltı|zeytin|pankek)/.test(nameLower)) {
    category = 'breakfast';
  } else if (/(salata|roka|yeşillik|marul|sebze|kabak|fasulye|brokoli|enginar|cacık)/.test(nameLower)) {
    category = 'salad';
  } else if (/(çorba|mercimek|pilav|bulgur|pirinç|makarna|ekmek|patates|börek|mantı|kinoa)/.test(nameLower)) {
    category = 'grain_soup';
  } else if (/(yoğurt|kefir|meyve|elma|muz|badem|ceviz|fındık|kuruyemiş|bar|hurma|çilek)/.test(nameLower)) {
    category = 'snack';
  } else if (/(tavuk|hindi|köfte|dana|et|somon|balık|levrek|ton|biftek|bonfile|kebab|kebap|hellim)/.test(nameLower)) {
    category = 'protein';
  } else if (item) {
    const pCal = item.baseProtein * 4;
    const cCal = item.baseCarbs * 4;
    if (mealType === 'breakfast') category = 'breakfast';
    else if (mealType === 'snack' || item.baseCalories <= 210) category = 'snack';
    else if (pCal >= cCal * 1.1) category = 'protein';
    else category = 'grain_soup';
  } else {
    category = mealType === 'breakfast' ? 'breakfast' : mealType === 'snack' ? 'snack' : 'protein';
  }

  const pool = DISAMBIGUATION_POOLS[category];
  const filtered = pool.filter(
    (alt) => alt.name.toLocaleLowerCase('tr-TR') !== nameLower
  );
  return (filtered.length >= 4 ? filtered : pool).slice(0, 4);
}

interface EditablePlateItem {
  id: string;
  foodName: string;
  baseGrams: number;
  currentGrams: number;
  confidenceScore: number;
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
  baseFiber: number;
  baseIngredients?: IngredientEstimate[] | null;
}

function buildInitialPlateItems(
  detectedFood?: FoodItemDetection,
  detectedFoods?: FoodItemDetection[],
  useMockData?: boolean
): EditablePlateItem[] {
  if (detectedFoods && detectedFoods.length > 0) {
    return detectedFoods.map((f, i) => ({
      id: f.id || `item-${i}`,
      foodName: f.foodName,
      baseGrams: f.portionGrams || 150,
      currentGrams: f.portionGrams || 150,
      confidenceScore: f.confidenceScore || 0.9,
      baseCalories: f.nutrition.calories,
      baseProtein: f.nutrition.proteinGrams,
      baseCarbs: f.nutrition.carbsGrams,
      baseFat: f.nutrition.fatGrams,
      baseFiber:
        f.nutrition.fiberGrams ??
        Math.round((f.nutrition.carbsGrams || 0) * 0.15 * 10) / 10,
      baseIngredients: f.ingredients ?? null,
    }));
  }

  if (detectedFood) {
    return [
      {
        id: detectedFood.id || 'item-1',
        foodName: detectedFood.foodName || MOCK_DETECTED_MEAL.foodName,
        baseGrams: detectedFood.portionGrams || 180,
        currentGrams: detectedFood.portionGrams || 180,
        confidenceScore: detectedFood.confidenceScore || 0.94,
        baseCalories: detectedFood.nutrition.calories ?? 297,
        baseProtein: detectedFood.nutrition.proteinGrams ?? 55.8,
        baseCarbs: detectedFood.nutrition.carbsGrams ?? 0,
        baseFat: detectedFood.nutrition.fatGrams ?? 6.5,
        baseFiber: detectedFood.nutrition.fiberGrams ?? 2.4,
        baseIngredients: detectedFood.ingredients ?? null,
      },
    ];
  }

  if (useMockData) {
    return [
      {
        id: 'item-1',
        foodName: 'Izgara Tavuk Göğsü',
        baseGrams: 180,
        currentGrams: 180,
        confidenceScore: 0.94,
        baseCalories: 297,
        baseProtein: 55.8,
        baseCarbs: 0,
        baseFat: 6.5,
        baseFiber: 0,
        baseIngredients: [
          { name: 'Tavuk göğsü', grams: 165, calories: 272 },
          { name: 'Zeytinyağı & baharat marine', grams: 15, calories: 25 },
        ],
      },
      {
        id: 'item-2',
        foodName: 'Kinoa & Akdeniz Salatası',
        baseGrams: 150,
        currentGrams: 150,
        confidenceScore: 0.88,
        baseCalories: 185,
        baseProtein: 5.2,
        baseCarbs: 28.4,
        baseFat: 6.1,
        baseFiber: 4.8,
        baseIngredients: [
          { name: 'Haşlanmış kinoa', grams: 80, calories: 96 },
          { name: 'Akdeniz yeşilliği & roka', grams: 35, calories: 10 },
          { name: 'Çeri domates & salatalık', grams: 25, calories: 8 },
          { name: 'Zeytinyağlı nar ekşili sos', grams: 10, calories: 71 },
        ],
      },
    ];
  }

  return [];
}

const PIN_COORDINATES: { top: `${number}%`; left: `${number}%` }[] = [
  { top: '22%', left: '8%' },
  { top: '58%', left: '34%' },
  { top: '28%', left: '52%' },
];

export const FoodAnalysisModal: React.FC<FoodAnalysisModalProps> = ({
  visible,
  imageUri,
  plateName,
  detectedFood,
  detectedFoods,
  onClose,
  onConfirm,
  onAskDietitian,
}) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const useMockData = useDietStore((state) => state.useMockData);
  const activeDietPlan = useDietStore((state) => state.activeDietPlan);
  const planCompletions = useDietStore((state) => state.planCompletions);
  const linkMealToPlanSlot = useDietStore((state) => state.linkMealToPlanSlot);
  const setPendingChatPrompt = useDietStore((state) => state.setPendingChatPrompt);
  const getDailySummary = useDietStore((state) => state.getDailySummary);
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const addMeal = useDietStore((state) => state.addMeal);
  const updateMeal = useDietStore((state) => state.updateMeal);

  const todayKey = getLocalIsoDate();
  const todayCompletions = useMemo(
    () => planCompletions[todayKey] ?? {},
    [planCompletions, todayKey]
  );

  const [selectedMealType, setSelectedMealType] = useState<MealType>(() =>
    getDefaultMealType(activeDietPlan, todayCompletions, new Date())
  );
  const [markMatchingSlotDone, setMarkMatchingSlotDone] = useState<boolean>(true);
  const [isSaved, setIsSaved] = useState(false);
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const [showDisambiguation, setShowDisambiguation] = useState(false);
  const [hasExtraSauce, setHasExtraSauce] = useState(false);

  // Initialize plate items (supports both single barcode items and multi-item AI plates)
  const [plateItems, setPlateItems] = useState<EditablePlateItem[]>(() =>
    buildInitialPlateItems(detectedFood, detectedFoods, useMockData)
  );

  const syncKey = `${visible}-${imageUri ?? ''}-${detectedFood?.id ?? ''}-${
    detectedFoods?.map((f) => f.id).join(',') ?? ''
  }`;
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);

  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (visible) {
      setIsSaved(false);
      setShowDisambiguation(false);
      setHasExtraSauce(false);
      setActiveItemIndex(0);
      setMarkMatchingSlotDone(true);
      setSelectedMealType(getDefaultMealType(activeDietPlan, todayCompletions, new Date()));
      setPlateItems(buildInitialPlateItems(detectedFood, detectedFoods, useMockData));
    }
  }

  const activeItem = plateItems[activeItemIndex] || plateItems[0];
  const contextualAlternatives = useMemo(
    () => getContextualAlternatives(activeItem, selectedMealType),
    [activeItem, selectedMealType]
  );

  // Find best matching slot in activeDietPlan for selectedMealType
  const matchingPlanSlot: DietPlanSlot | null = useMemo(() => {
    if (!activeDietPlan || !activeDietPlan.slots.length) return null;
    const sameCategory = activeDietPlan.slots.filter(
      (slot) => SLOT_TO_MEAL_TYPE[slot.slotId] === selectedMealType
    );
    if (sameCategory.length === 0) return null;

    const highlightedId = getHighlightedSlotId(activeDietPlan, todayCompletions, new Date());
    const highlightedMatch = sameCategory.find((s) => s.slotId === highlightedId);
    if (highlightedMatch) return highlightedMatch;

    const firstUndone = sameCategory.find((s) => !todayCompletions[s.slotId]);
    return firstUndone ?? sameCategory[0];
  }, [activeDietPlan, selectedMealType, todayCompletions]);

  const isMatchingSlotAlreadyDone = Boolean(
    matchingPlanSlot && todayCompletions[matchingPlanSlot.slotId]
  );
  const dailySummary = getDailySummary();

  // Update current grams for the selected item on the plate
  const handleUpdateItemGrams = (newGrams: number) => {
    setPlateItems((prev) => {
      const updated = [...prev];
      if (updated[activeItemIndex]) {
        updated[activeItemIndex] = {
          ...updated[activeItemIndex],
          currentGrams: newGrams,
        };
      }
      return updated;
    });
  };

  // Swap active item name, base nutrition & default portion grams with an alternative choice
  const handleSelectAlternative = (alt: AlternativeFoodChoice) => {
    const targetGrams = alt.grams ?? 180;
    setPlateItems((prev) => {
      const updated = [...prev];
      if (updated[activeItemIndex]) {
        updated[activeItemIndex] = {
          ...updated[activeItemIndex],
          foodName: alt.name,
          baseGrams: targetGrams,
          currentGrams: targetGrams,
          baseCalories: alt.calories,
          baseProtein: alt.protein,
          baseCarbs: alt.carbs,
          baseFat: alt.fat,
          baseIngredients: null,
          confidenceScore: 0.96, // User explicitly confirmed
        };
      }
      return updated;
    });
    setShowDisambiguation(false);
  };

  // Calculate plate totals across all detected items
  const totalPlateCalories =
    plateItems.reduce((acc, item) => {
      const factor = item.currentGrams / (item.baseGrams > 0 ? item.baseGrams : 1);
      return acc + Math.round(item.baseCalories * factor);
    }, 0) + (hasExtraSauce ? 45 : 0);

  const totalPlateProtein =
    Math.round(
      plateItems.reduce((acc, item) => {
        const factor = item.currentGrams / (item.baseGrams > 0 ? item.baseGrams : 1);
        return acc + item.baseProtein * factor;
      }, 0) * 10
    ) / 10;

  const totalPlateCarbs =
    Math.round(
      plateItems.reduce((acc, item) => {
        const factor = item.currentGrams / (item.baseGrams > 0 ? item.baseGrams : 1);
        return acc + item.baseCarbs * factor;
      }, 0) * 10
    ) / 10;

  const totalPlateFat =
    Math.round(
      (plateItems.reduce((acc, item) => {
        const factor = item.currentGrams / (item.baseGrams > 0 ? item.baseGrams : 1);
        return acc + item.baseFat * factor;
      }, 0) +
        (hasExtraSauce ? 5.0 : 0)) *
        10
    ) / 10;

  const totalPlateFiber =
    Math.round(
      plateItems.reduce((acc, item) => {
        const factor = item.currentGrams / (item.baseGrams > 0 ? item.baseGrams : 1);
        return acc + item.baseFiber * factor;
      }, 0) * 10
    ) / 10;

  const totalPlateGrams = plateItems.reduce((acc, item) => acc + item.currentGrams, 0);

  const handleSaveMeal = () => {
    setIsSaved(true);

    const plateTitle = plateItems.map((p) => p.foodName).join(' + ');

    // Match allergens against userProfile using centralized matcher
    const userAllergies = useDietStore.getState().userProfile.allergies || [];
    const { matchedUserAllergies: detectedAllergens } = matchUserAllergens({
      foodText: plateTitle,
      userAllergies,
    });

    const mealPayload: LoggedMealPayload = {
      name: plateTitle,
      portionGrams: totalPlateGrams,
      mealType: selectedMealType,
      calories: totalPlateCalories,
      proteinGrams: totalPlateProtein,
      carbsGrams: totalPlateCarbs,
      fatGrams: totalPlateFat,
      fiberGrams: totalPlateFiber,
      imageUrl: imageUri || undefined,
      allergens: detectedAllergens.length > 0 ? detectedAllergens : undefined,
      warningMessage:
        detectedAllergens.length > 0
          ? `⚠️ ${detectedAllergens.join(', ')} Uyarısı`
          : undefined,
    };

    const createdMeal = addMeal(mealPayload);
    if (activeDietPlan && matchingPlanSlot && markMatchingSlotDone && createdMeal?.id) {
      linkMealToPlanSlot(matchingPlanSlot.slotId, createdMeal.id);
    }
    apiService
      .createMealLog(mealPayload)
      .then((res) => {
        if (res?.id && createdMeal?.id) {
          updateMeal(createdMeal.id, { backendMealId: res.id });
        }
      })
      .catch(() => {});

    if (onConfirm) {
      onConfirm(mealPayload);
      setIsSaved(false);
      onClose();
    } else {
      setTimeout(() => {
        setIsSaved(false);
        onClose();
      }, 700);
    }
  };

  const handleAskDietitianAboutPlate = () => {
    const plateTitle =
      (plateName && plateName.trim()) || plateItems.map((p) => p.foodName).join(' + ');
    const mealLabel =
      MEAL_OPTIONS.find((opt) => opt.type === selectedMealType)?.label ?? 'öğün';
    const slotContext = matchingPlanSlot
      ? ` Planımdaki ${matchingPlanSlot.label} hedefi ${Math.round(
          matchingPlanSlot.targetKcal
        )} kcal.`
      : '';
    const prompt = `Tabağımda ${plateTitle} (${totalPlateGrams}g, ${totalPlateCalories} kcal; Protein ${totalPlateProtein}g, Karb ${totalPlateCarbs}g, Yağ ${totalPlateFat}g) var. Bunu ${mealLabel} öğünü olarak değerlendirip kalan günlük bütçeme (${dailySummary.remainingCalories} kcal) göre yorumlar mısın?${slotContext}`;

    setPendingChatPrompt(prompt);
    onClose();
    onAskDietitian?.();
  };

  if (!activeItem) {
    if (!visible) return null;
    return (
      <Modal visible={visible} transparent={true} animationType="fade" onRequestClose={onClose}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.backdropDismissArea}
            activeOpacity={1}
            onPress={onClose}
          />
          <View style={[styles.drawerContainer, { padding: Spacing.xl, alignItems: 'center' }]}>
            <Text style={{ fontSize: 40, marginBottom: Spacing.md }}>🍽️</Text>
            <Text style={[styles.headerTitle, { textAlign: 'center' }]}>Tabak Verisi Bulunamadı</Text>
            <Text style={{ ...Typography.caption, color: theme.textMuted, textAlign: 'center', marginVertical: Spacing.md }}>
              Fotoğraftan yemek tespit edilemedi veya analiz sonucu yüklenemedi. Lütfen tekrar deneyin.
            </Text>
            <TouchableOpacity
              style={[styles.confirmButton, { width: '100%', marginTop: Spacing.md }]}
              onPress={onClose}
            >
              <Text style={styles.confirmButtonText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  }

  const confidencePercent = Math.round((activeItem.confidenceScore || 0.9) * 100);

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <TouchableOpacity
          style={styles.backdropDismissArea}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.drawerContainer}>
          <View style={styles.dragIndicatorWrapper}>
            <View style={styles.dragIndicator} />
          </View>

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTextGroup}>
              <View style={styles.headerBadge}>
                <Text style={styles.headerBadgeDot}>●</Text>
                <Text style={styles.headerBadgeText}>AI Çoklu Besin Motoru</Text>
              </View>
              <Text style={styles.headerTitle}>Tabağınız Analiz Edildi ✨</Text>
            </View>

            <TouchableOpacity
              style={styles.closeIconButton}
              onPress={onClose}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <AppIcon name="x" size={18} color={theme.textSecondary} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Phase 3.2: Cal AI Interactive Food Pin Overlay on Captured Photo */}
            {imageUri && (
              <View style={styles.interactivePhotoWrapper}>
                <Image
                  source={{ uri: imageUri }}
                  style={styles.interactivePhoto}
                  resizeMode="cover"
                />
                <View style={styles.photoDimOverlay} />

                <View style={styles.photoTopHintBadge}>
                  <Text style={styles.photoTopHintText}>
                    🎯 Düzenlemek istediğiniz besin etiketine dokunun
                  </Text>
                </View>

                {plateItems
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ idx }) => plateItems.length <= 3 || idx === activeItemIndex)
                  .map(({ item, idx }) => {
                    const isSelected = idx === activeItemIndex;
                    const coord =
                      plateItems.length > 3
                        ? PIN_COORDINATES[0]
                        : PIN_COORDINATES[idx % PIN_COORDINATES.length];
                    return (
                      <TouchableOpacity
                        key={`pin-${item.id}`}
                        style={[
                          styles.foodPinChip,
                          { top: coord.top, left: coord.left },
                          isSelected && styles.foodPinChipActive,
                        ]}
                        onPress={() => {
                          setActiveItemIndex(idx);
                          setShowDisambiguation(false);
                        }}
                        activeOpacity={0.85}
                      >
                        <View
                          style={[
                            styles.foodPinDot,
                            isSelected && { backgroundColor: '#FFFFFF' },
                          ]}
                        />
                        <Text
                          style={[
                            styles.foodPinTitle,
                            isSelected && styles.foodPinTitleActive,
                          ]}
                          numberOfLines={1}
                        >
                          {idx === 0 ? '🍗' : '🥗'} {item.foodName}
                        </Text>
                        <View
                          style={[
                            styles.foodPinGramPill,
                            isSelected && { backgroundColor: 'rgba(255,255,255,0.25)' },
                          ]}
                        >
                          <Text style={styles.foodPinGramText}>{item.currentGrams}g</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
              </View>
            )}

            {/* Separate Plate Name Banner (distinct from individual dish items & ingredients) */}
            {Boolean(plateName && plateName.trim()) && (
              <View style={styles.plateNameCard}>
                <View style={styles.plateNameIconCircle}>
                  <AppIcon name="sparkles" size={15} color={theme.primary} strokeWidth={2.2} />
                </View>
                <View style={styles.plateNameTextCol}>
                  <Text style={styles.plateNameBadge}>TABAK ADI</Text>
                  <Text style={styles.plateNameTitle} numberOfLines={2}>
                    {plateName?.trim()}
                  </Text>
                </View>
              </View>
            )}

            {/* Multi-Item Plate Tabs (Horizontal ScrollView prevents letter-by-letter squashing on breakfast plates) */}
            {plateItems.length > 1 && (
              <View style={styles.plateItemsSection}>
                <Text style={styles.sectionSmallTitle}>
                  TABAĞINIZDAKİ YEMEKLER ({plateItems.length})
                </Text>
                <ScrollView
                  horizontal={true}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.plateTabsRow}
                >
                  {plateItems.map((item, idx) => {
                    const isSelected = idx === activeItemIndex;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={[styles.plateTab, isSelected && styles.plateTabActive]}
                        onPress={() => {
                          setActiveItemIndex(idx);
                          setShowDisambiguation(false);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.plateTabText,
                            isSelected && styles.plateTabTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {idx === 0 ? '🍽️' : '🥗'} {item.foodName} ({item.currentGrams}g)
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Main Detected Food Overview Card */}
            <View style={styles.overviewCard}>
              <View style={styles.overviewTopRow}>
                <View style={styles.overviewInfo}>
                  <Text style={styles.foodNameText} numberOfLines={2}>
                    {activeItem.foodName}
                  </Text>

                  <View style={styles.tagsRow}>
                    <View
                      style={[
                        styles.confidenceTag,
                        confidencePercent < 75 && {
                          backgroundColor: '#FEF3C7',
                          borderColor: '#FDE68A',
                        },
                      ]}
                    >
                      <AppIcon
                        name={confidencePercent < 75 ? 'alert' : 'shield'}
                        size={12}
                        color={
                          confidencePercent < 75
                            ? '#B45309'
                            : isDarkMode
                            ? theme.primary
                            : Colors.primaryDark
                        }
                        strokeWidth={2.2}
                      />
                      <Text
                        style={[
                          styles.confidenceTagText,
                          confidencePercent < 75 && { color: '#B45309' },
                        ]}
                      >
                        %{confidencePercent} Güven
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.disambiguateButton}
                      onPress={() => setShowDisambiguation(!showDisambiguation)}
                      activeOpacity={0.7}
                    >
                      {!showDisambiguation && (
                        <AppIcon
                          name="search"
                          size={12}
                          color={isDarkMode ? theme.primary : Colors.primaryDark}
                          strokeWidth={2.1}
                        />
                      )}
                      <Text style={styles.disambiguateButtonText}>
                        {showDisambiguation ? 'Kapat' : 'Tahmin Yanlış mı?'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {imageUri && (
                  <View style={styles.thumbnailWrapper}>
                    <Image
                      source={{ uri: imageUri }}
                      style={styles.thumbnailImage}
                      resizeMode="cover"
                    />
                    <View style={styles.thumbnailGlowBadge}>
                      <Text style={styles.thumbnailGlowText}>AI</Text>
                    </View>
                  </View>
                )}
              </View>

              {/* Low Confidence / Alternative Choice Disambiguation Drawer */}
              {showDisambiguation && (
                <View style={styles.disambiguationBox}>
                  <Text style={styles.disambiguationTitle}>
                    Emin olamadık; tabağınızdaki hangisi?
                  </Text>
                  <View style={styles.altButtonsCol}>
                    {contextualAlternatives.map((alt) => (
                      <TouchableOpacity
                        key={alt.name}
                        style={styles.altChoiceButton}
                        onPress={() => handleSelectAlternative(alt)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.altChoiceName}>• {alt.name}</Text>
                        <Text style={styles.altChoiceSub}>{alt.calories} kcal</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              {/* Calories Hero Banner for Entire Plate */}
              <View style={styles.caloriesBanner}>
                <View style={styles.caloriesLeft}>
                  <Text style={styles.caloriesLabel}>
                    Toplam Tabak Enerjisi ({totalPlateGrams}g)
                  </Text>
                  <Text style={styles.caloriesValue}>
                    {totalPlateCalories}{' '}
                    <Text style={styles.caloriesUnit}>kcal</Text>
                  </Text>
                </View>
                <View style={styles.calorieIconCircle}>
                  <AppIcon name="flame" size={22} color={theme.calories} strokeWidth={2.2} />
                </View>
              </View>

              {/* Macro Distribution for Entire Plate */}
              <View style={styles.macrosGrid}>
                <View
                  style={[
                    styles.macroCard,
                    { borderColor: isDarkMode ? '#1E3A8A' : Colors.proteinLight },
                  ]}
                >
                  <View
                    style={[
                      styles.macroPill,
                      {
                        backgroundColor: isDarkMode
                          ? 'rgba(59, 130, 246, 0.2)'
                          : Colors.proteinLight,
                      },
                    ]}
                  >
                    <Text style={[styles.macroPillText, { color: theme.protein }]}>
                      Protein
                    </Text>
                  </View>
                  <Text style={styles.macroValue}>{totalPlateProtein}g</Text>
                </View>

                <View
                  style={[
                    styles.macroCard,
                    { borderColor: isDarkMode ? '#78350F' : Colors.carbsLight },
                  ]}
                >
                  <View
                    style={[
                      styles.macroPill,
                      {
                        backgroundColor: isDarkMode
                          ? 'rgba(245, 158, 11, 0.2)'
                          : Colors.carbsLight,
                      },
                    ]}
                  >
                    <Text style={[styles.macroPillText, { color: isDarkMode ? '#FCD34D' : '#B45309' }]}>
                      Karb
                    </Text>
                  </View>
                  <Text style={styles.macroValue}>{totalPlateCarbs}g</Text>
                </View>

                <View
                  style={[
                    styles.macroCard,
                    { borderColor: isDarkMode ? '#831843' : Colors.fatLight },
                  ]}
                >
                  <View
                    style={[
                      styles.macroPill,
                      {
                        backgroundColor: isDarkMode
                          ? 'rgba(236, 72, 153, 0.2)'
                          : Colors.fatLight,
                      },
                    ]}
                  >
                    <Text style={[styles.macroPillText, { color: theme.fat }]}>
                      Yağ
                    </Text>
                  </View>
                  <Text style={styles.macroValue}>{totalPlateFat}g</Text>
                </View>

                <View
                  style={[
                    styles.macroCard,
                    { borderColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight },
                  ]}
                >
                  <View
                    style={[
                      styles.macroPill,
                      {
                        backgroundColor: isDarkMode
                          ? theme.primaryMuted
                          : Colors.primaryLight,
                      },
                    ]}
                  >
                    <Text style={[styles.macroPillText, { color: theme.primary }]}>
                      Lif
                    </Text>
                  </View>
                  <Text style={styles.macroValue}>{totalPlateFiber}g</Text>
                </View>
              </View>

              {/* Extra Sauce / Oil Addon Toggle */}
              <View style={styles.sauceToggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sauceToggleTitle}>
                    🥣 Zeytinyağı / Salata Sosu (+45 kcal)
                  </Text>
                  <Text style={styles.sauceToggleSub}>
                    Tabağınızda ekstra zeytinyağı veya sos var mı?
                  </Text>
                </View>
                <Switch
                  value={hasExtraSauce}
                  onValueChange={setHasExtraSauce}
                  trackColor={{ false: theme.border, true: theme.primaryLight }}
                  thumbColor={hasExtraSauce ? theme.primary : '#f4f3f4'}
                />
              </View>
            </View>

            {/* Individual Portion Slider for Active Item */}
            <PortionSlider
              value={activeItem.currentGrams}
              baseValue={activeItem.baseGrams}
              onChange={handleUpdateItemGrams}
            />

            {/* Dedicated Estimated Ingredients & Grams Box (live-scaled with portion slider) */}
            {activeItem.baseIngredients && activeItem.baseIngredients.length > 0 && (
              <IngredientsBreakdownBox
                ingredients={activeItem.baseIngredients}
                scaleRatio={
                  activeItem.currentGrams / (activeItem.baseGrams > 0 ? activeItem.baseGrams : 1)
                }
                isDarkMode={isDarkMode}
              />
            )}

            {/* Meal Type Selector */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>Hangi Öğün Olarak Eklensin?</Text>
              <View style={styles.mealOptionsRow}>
                {MEAL_OPTIONS.map((opt) => {
                  const isSelected = selectedMealType === opt.type;
                  return (
                    <TouchableOpacity
                      key={opt.type}
                      style={[
                        styles.mealOptionCard,
                        isSelected && styles.mealOptionCardActive,
                      ]}
                      onPress={() => setSelectedMealType(opt.type)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.mealOptionIconWrap}>
                        <AppIcon
                          name={opt.iconName}
                          size={17}
                          color={
                            isSelected
                              ? isDarkMode
                                ? theme.primary
                                : Colors.primaryDark
                              : theme.textMuted
                          }
                          strokeWidth={2.1}
                        />
                      </View>
                      <Text
                        style={[
                          styles.mealOptionLabel,
                          isSelected && styles.mealOptionLabelActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Plan & Remaining Budget Fit Banner */}
            {activeDietPlan && (
              (() => {
                const slotTarget = matchingPlanSlot ? Math.round(matchingPlanSlot.targetKcal) : null;
                const slotDiff = slotTarget !== null ? totalPlateCalories - slotTarget : null;
                const remainingBefore = dailySummary.remainingCalories;
                const remainingAfter = remainingBefore - totalPlateCalories;
                const isOverBudget = remainingAfter < 0;
                const isOverSlot = slotTarget !== null && totalPlateCalories > slotTarget * 1.2;
                const toneColor =
                  isOverBudget || isOverSlot
                    ? isDarkMode
                      ? '#FCA5A5'
                      : Colors.danger
                    : slotTarget !== null && totalPlateCalories > slotTarget * 1.05
                    ? isDarkMode
                      ? '#FCD34D'
                      : '#B45309'
                    : isDarkMode
                    ? '#6EE7B7'
                    : Colors.primaryDark;
                const toneBg =
                  isOverBudget || isOverSlot
                    ? isDarkMode
                      ? 'rgba(239, 68, 68, 0.14)'
                      : '#FEF2F2'
                    : slotTarget !== null && totalPlateCalories > slotTarget * 1.05
                    ? isDarkMode
                      ? 'rgba(245, 158, 11, 0.14)'
                      : '#FFFBEB'
                    : isDarkMode
                    ? 'rgba(16, 185, 129, 0.14)'
                    : '#ECFDF5';
                const toneBorder =
                  isOverBudget || isOverSlot
                    ? isDarkMode
                      ? 'rgba(239, 68, 68, 0.35)'
                      : '#FECACA'
                    : slotTarget !== null && totalPlateCalories > slotTarget * 1.05
                    ? isDarkMode
                      ? 'rgba(245, 158, 11, 0.35)'
                      : '#FDE68A'
                    : isDarkMode
                    ? 'rgba(16, 185, 129, 0.35)'
                    : '#A7F3D0';

                return (
                  <View
                    style={[
                      styles.planFitCard,
                      { backgroundColor: toneBg, borderColor: toneBorder },
                    ]}
                  >
                    <View style={styles.planFitHeader}>
                      <AppIcon name="target" size={14} color={toneColor} strokeWidth={2.2} />
                      <Text style={[styles.planFitTitle, { color: toneColor }]}>
                        Plan & Kalan Bütçe Uyumu
                      </Text>
                    </View>

                    {matchingPlanSlot && slotTarget !== null && slotDiff !== null && (
                      <Text style={styles.planFitLine}>
                        {matchingPlanSlot.label} hedefi: {slotTarget} kcal • Bu tabak:{' '}
                        {totalPlateCalories} kcal (
                        {slotDiff > 0 ? `+${slotDiff}` : slotDiff === 0 ? 'Tam' : `${slotDiff}`}{' '}
                        kcal)
                      </Text>
                    )}

                    <Text style={styles.planFitLine}>
                      {isOverBudget
                        ? `Günlük kalan bütçeyi ${Math.abs(remainingAfter)} kcal aşıyor (Kalan: ${remainingBefore} kcal)`
                        : `Kalan günlük bütçe: ${remainingBefore} → ${remainingAfter} kcal`}
                    </Text>

                    {matchingPlanSlot && (
                      <View style={styles.planLinkToggleRow}>
                        <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                          <Text style={styles.planLinkToggleTitle}>
                            Eşleşen plan öğününü tamamlandı işaretle
                          </Text>
                          <Text style={styles.planLinkToggleSub}>
                            {matchingPlanSlot.label} ({matchingPlanSlot.time})
                            {isMatchingSlotAlreadyDone ? ' • Zaten tamamlandı' : ''}
                          </Text>
                        </View>
                        <Switch
                          value={markMatchingSlotDone}
                          onValueChange={setMarkMatchingSlotDone}
                          trackColor={{ false: theme.border, true: theme.primaryLight }}
                          thumbColor={markMatchingSlotDone ? theme.primary : '#f4f3f4'}
                        />
                      </View>
                    )}
                  </View>
                );
              })()
            )}

            {/* Primary Save CTA Button */}
            <TouchableOpacity
              style={[styles.confirmButton, isSaved && styles.confirmButtonSuccess]}
              onPress={handleSaveMeal}
              disabled={isSaved}
              activeOpacity={0.85}
            >
              <Text style={styles.confirmButtonText}>
                {isSaved
                  ? '✓ Günlüğe Kaydedildi!'
                  : `Tüm Tabağı Kaydet (${totalPlateCalories} kcal)`}
              </Text>
            </TouchableOpacity>

            {/* Ask Dietitian CTA Button */}
            <TouchableOpacity
              style={styles.askDietitianButton}
              onPress={handleAskDietitianAboutPlate}
              activeOpacity={0.8}
            >
              <AppIcon
                name="chat"
                size={16}
                color={isDarkMode ? theme.primary : Colors.primaryDark}
                strokeWidth={2.2}
              />
              <Text style={styles.askDietitianButtonText}>Bu Tabağı Danışmana Sor</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    modalOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
    backdropDismissArea: {
      flex: 1,
    },
    drawerContainer: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: BorderRadius.xxl,
      borderTopRightRadius: BorderRadius.xxl,
      maxHeight: SCREEN_HEIGHT * 0.92,
      paddingTop: Spacing.xs,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.xxl,
      ...Shadows.floating,
    },
    dragIndicatorWrapper: {
      alignItems: 'center',
      paddingVertical: Spacing.xs,
    },
    dragIndicator: {
      width: 44,
      height: 5,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.border,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      marginBottom: Spacing.md,
    },
    headerTextGroup: {
      flex: 1,
    },
    headerBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 2,
    },
    headerBadgeDot: {
      fontSize: 8,
      color: theme.primary,
    },
    headerBadgeText: {
      ...Typography.tiny,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '700',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    headerTitle: {
      ...Typography.h2,
      color: theme.textPrimary,
    },
    closeIconButton: {
      width: 32,
      height: 32,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIconText: {
      fontSize: 16,
      color: theme.textSecondary,
      fontWeight: 'bold',
    },
    scrollContent: {
      paddingBottom: Spacing.xl,
    },
    interactivePhotoWrapper: {
      width: '100%',
      height: 155,
      borderRadius: BorderRadius.xl,
      overflow: 'hidden',
      marginBottom: Spacing.md,
      borderWidth: 1.5,
      borderColor: theme.border,
      position: 'relative',
    },
    interactivePhoto: {
      width: '100%',
      height: '100%',
    },
    photoDimOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.28)',
    },
    photoTopHintBadge: {
      position: 'absolute',
      top: 8,
      left: 10,
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
    },
    photoTopHintText: {
      ...Typography.tiny,
      fontSize: 10,
      color: '#FFFFFF',
      fontWeight: '600',
    },
    foodPinChip: {
      position: 'absolute',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: BorderRadius.full,
      borderWidth: 1.5,
      borderColor: 'rgba(255, 255, 255, 0.4)',
      maxWidth: '82%',
      ...Shadows.card,
    },
    foodPinChipActive: {
      backgroundColor: Colors.primary,
      borderColor: '#FFFFFF',
    },
    foodPinDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.primary,
      marginRight: 5,
    },
    foodPinTitle: {
      ...Typography.tiny,
      color: '#FFFFFF',
      fontWeight: '700',
      marginRight: 6,
    },
    foodPinTitleActive: {
      color: '#FFFFFF',
      fontWeight: '800',
    },
    foodPinGramPill: {
      backgroundColor: 'rgba(255, 255, 255, 0.15)',
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: BorderRadius.full,
    },
    foodPinGramText: {
      ...Typography.tiny,
      fontSize: 10,
      color: '#FFFFFF',
      fontWeight: '700',
    },
    plateNameCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.12)' : Colors.primaryMuted,
      borderRadius: BorderRadius.lg,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : Colors.primaryLight,
      marginBottom: Spacing.sm + 2,
    },
    plateNameIconCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.2)' : '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.sm,
    },
    plateNameTextCol: {
      flex: 1,
    },
    plateNameBadge: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.7,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    plateNameTitle: {
      ...Typography.bodyBold,
      fontSize: 15,
      color: theme.textPrimary,
      marginTop: 1,
    },
    plateItemsSection: {
      marginBottom: Spacing.sm,
    },
    sectionSmallTitle: {
      ...Typography.tiny,
      fontWeight: '700',
      color: theme.textMuted,
      marginBottom: Spacing.xs,
      letterSpacing: 0.5,
    },
    plateTabsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
      paddingVertical: 2,
      paddingRight: Spacing.sm,
    },
    plateTab: {
      flexShrink: 0,
      paddingVertical: Spacing.sm,
      paddingHorizontal: Spacing.md,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.full,
      borderWidth: 1.5,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    plateTabActive: {
      backgroundColor: isDarkMode ? theme.primaryMuted : '#ECFDF5',
      borderColor: theme.primary,
    },
    plateTabText: {
      ...Typography.tiny,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    plateTabTextActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '700',
    },
    overviewCard: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
      ...Shadows.card,
      marginBottom: Spacing.md,
    },
    overviewTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.md,
    },
    overviewInfo: {
      flex: 1,
      paddingRight: Spacing.sm,
    },
    foodNameText: {
      ...Typography.h3,
      color: theme.textPrimary,
      marginBottom: Spacing.xs,
    },
    tagsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      alignItems: 'center',
    },
    confidenceTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: isDarkMode ? theme.primary : Colors.primaryMuted,
    },
    confidenceTagText: {
      ...Typography.tiny,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '700',
    },
    disambiguateButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    disambiguateButtonText: {
      ...Typography.tiny,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '600',
    },
    disambiguationBox: {
      backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7',
      borderRadius: BorderRadius.lg,
      padding: Spacing.sm,
      marginBottom: Spacing.md,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
    },
    disambiguationTitle: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? '#FCD34D' : '#92400E',
      marginBottom: Spacing.xs,
    },
    altButtonsCol: {
      gap: 4,
    },
    altChoiceButton: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 6,
      paddingHorizontal: Spacing.sm,
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.sm,
    },
    altChoiceName: {
      ...Typography.captionBold,
      color: theme.textPrimary,
    },
    altChoiceSub: {
      ...Typography.tiny,
      color: theme.calories,
      fontWeight: '700',
    },
    thumbnailWrapper: {
      position: 'relative',
      width: 60,
      height: 60,
      borderRadius: BorderRadius.lg,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: theme.primary,
    },
    thumbnailImage: {
      width: '100%',
      height: '100%',
    },
    thumbnailGlowBadge: {
      position: 'absolute',
      bottom: 2,
      right: 2,
      backgroundColor: theme.primary,
      borderRadius: BorderRadius.xs,
      paddingHorizontal: 4,
      paddingVertical: 1,
    },
    thumbnailGlowText: {
      fontSize: 9,
      fontWeight: 'bold',
      color: Colors.textInverse,
    },
    caloriesBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: theme.surfaceSubtle,
      padding: Spacing.md,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: Spacing.md,
    },
    caloriesLeft: {
      flex: 1,
    },
    caloriesLabel: {
      ...Typography.tiny,
      color: theme.textMuted,
      fontWeight: '600',
    },
    caloriesValue: {
      ...Typography.h1,
      color: theme.primary,
    },
    caloriesUnit: {
      fontSize: 16,
      fontWeight: '500',
      color: theme.textSecondary,
    },
    calorieIconCircle: {
      width: 44,
      height: 44,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.2)' : Colors.caloriesLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    calorieIcon: {
      fontSize: 22,
    },
    macrosGrid: {
      flexDirection: 'row',
      gap: Spacing.xs,
      marginBottom: Spacing.sm,
    },
    macroCard: {
      flex: 1,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.md,
      padding: Spacing.sm,
      alignItems: 'center',
      borderWidth: 1,
    },
    macroPill: {
      paddingHorizontal: Spacing.xs,
      paddingVertical: 2,
      borderRadius: BorderRadius.xs,
      marginBottom: 4,
    },
    macroPillText: {
      ...Typography.tiny,
      fontWeight: '700',
    },
    macroValue: {
      ...Typography.captionBold,
      color: theme.textPrimary,
    },
    sauceToggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: Spacing.sm,
      marginTop: Spacing.xs,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    sauceToggleTitle: {
      ...Typography.captionBold,
      color: theme.textPrimary,
    },
    sauceToggleSub: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
    },
    sectionBox: {
      marginBottom: Spacing.md,
    },
    sectionTitle: {
      ...Typography.bodyBold,
      color: theme.textPrimary,
      marginBottom: Spacing.xs,
    },
    mealOptionsRow: {
      flexDirection: 'row',
      gap: Spacing.xs,
    },
    mealOptionCard: {
      flex: 1,
      paddingVertical: Spacing.sm,
      paddingHorizontal: Spacing.xs,
      borderRadius: BorderRadius.md,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
    },
    mealOptionCardActive: {
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      borderColor: theme.primary,
    },
    mealOptionIconWrap: {
      marginBottom: 4,
    },
    mealOptionLabel: {
      ...Typography.tiny,
      color: theme.textSecondary,
      fontWeight: '600',
    },
    mealOptionLabelActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      fontWeight: '700',
    },
    planFitCard: {
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      padding: Spacing.md,
      marginBottom: Spacing.md,
      gap: 4,
    },
    planFitHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 2,
    },
    planFitTitle: {
      ...Typography.captionBold,
      fontSize: 12,
    },
    planFitLine: {
      ...Typography.tiny,
      fontSize: 12,
      color: theme.textSecondary,
      lineHeight: 17,
    },
    planLinkToggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: Spacing.sm,
      paddingTop: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    planLinkToggleTitle: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textPrimary,
    },
    planLinkToggleSub: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
      marginTop: 1,
    },
    confirmButton: {
      backgroundColor: theme.primary,
      paddingVertical: Spacing.md,
      borderRadius: BorderRadius.lg,
      alignItems: 'center',
      marginTop: Spacing.xs,
      marginBottom: Spacing.sm,
      ...Shadows.card,
    },
    confirmButtonSuccess: {
      backgroundColor: Colors.primaryDark,
    },
    confirmButtonText: {
      ...Typography.bodyBold,
      color: Colors.textInverse,
      fontSize: 16,
    },
    askDietitianButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingVertical: Spacing.sm + 4,
      borderRadius: BorderRadius.lg,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryMuted,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
      marginBottom: Spacing.md,
    },
    askDietitianButtonText: {
      ...Typography.captionBold,
      fontSize: 14,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
  });
