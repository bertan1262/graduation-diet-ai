export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type ServingUnitType = 'g' | 'portion' | 'piece' | 'slice' | 'bowl';

export interface NutritionalInfo {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
  sugarGrams?: number;
  sodiumMg?: number;
}

export interface IngredientEstimate {
  name: string;
  grams: number;
  calories?: number;
}

export interface FoodItemDetection {
  id: string;
  foodName: string;
  portionGrams: number;
  confidenceScore: number;
  nutrition: NutritionalInfo;
  nutritionSource?: string;
  allergens?: string[];
  ingredients?: IngredientEstimate[] | null;
  pinPosition?: { topPercent: number; leftPercent: number };
}

export interface RecognitionResponse {
  timestamp: string;
  plateName?: string | null;
  detectedFoods: FoodItemDetection[];
  totalNutrition: NutritionalInfo;
  disclaimer: string;
}

export interface LoggedMealItem {
  id: string;
  backendMealId?: number;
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
  servingUnit?: ServingUnitType;
  servingCount?: number;
  loggedAt: string; // ISO string or time "12:30"
  imageUrl?: string;
  allergens?: string[];
  warningMessage?: string;
}

export interface SuggestedMealAction {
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
}

export interface PendingMealAnalysis {
  status: 'idle' | 'analyzing' | 'ready' | 'failed';
  imageUri?: string;
  startedAt?: number;
  plateName?: string | null;
  detectedFood?: FoodItemDetection;
  detectedFoods?: FoodItemDetection[];
  errorMessage?: string;
}

export interface SystemHealthStatus {
  reachable: boolean;
  checkedAt: string;
  latencyMs: number;
  aiServiceReachable: boolean;
  llmServerReachable: boolean;
  hasLoadedModel: boolean;
  loadedModels: string[];
  activeChatModel: string | null;
  activeVisionModel: string | null;
  baseApiUrl: string | null;
  chatStore: string | null;
  aiMockFallback: boolean;
  errorMessage?: string | null;
}

export interface CustomRecipeIngredient {
  id: string;
  name: string;
  grams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
}

export interface CustomRecipe {
  id: string;
  title: string;
  servings: number;
  ingredients: CustomRecipeIngredient[];
  totalCalories: number;
  totalProteinGrams: number;
  totalCarbsGrams: number;
  totalFatGrams: number;
  totalFiberGrams: number;
  totalGrams: number;
}

export interface WeeklyWeightEntry {
  id: string;
  dateStr: string;
  weekLabel: string;
  weightKg: number;
  previousWeightKg: number;
  deltaKg: number;
  goalAtLog: DietaryGoal;
  caloriesAdjustedTo?: number;
}

export interface DailyAnalyticsRecord {
  date: string;
  dayLabel: string;
  calories: number;
  targetCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  waterMl: number;
  waterGoalMl: number;
  weightKg: number;
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type DietaryGoal = 'weight_loss' | 'muscle_gain' | 'maintenance';
export type CalculationBasis = 'current' | 'ideal' | 'adjusted';

export interface BMRCalculationRequest {
  weight_kg: number;
  height_cm: number;
  age: number;
  gender: 'male' | 'female';
  does_sports?: boolean;
  sports_days_per_week?: number;
  activity_level?: ActivityLevel;
  activity_factor?: number;
  goal?: DietaryGoal;
  calculation_basis?: CalculationBasis;
  has_diabetes?: boolean;
  has_cholesterol?: boolean;
  has_hypertension?: boolean;
  has_b12_deficiency?: boolean;
  has_iron_deficiency?: boolean;
  has_magnesium_deficiency?: boolean;
}

export interface BMRCalculationResponse {
  bmi: number;
  bmi_category?: string;
  is_obese?: boolean;
  bmr_formula_used: 'revised_harris_benedict' | 'mifflin_st_jeor' | string;
  bmr: number;
  tdee: number;
  activity_level: string;
  activity_factor: number;
  ideal_bmi_for_age: number;
  ideal_bmi_age_range?: string;
  ideal_weight_kg: number;
  ideal_bmr: number;
  ideal_tdee: number;
  adjusted_weight_kg?: number | null;
  practical_bmr?: number;
  practical_tdee?: number;
  practical_bmr_formula?: string;
  recommended_water_ml?: number;
  clinical_risk_notes?: string[];
  calculation_basis: CalculationBasis;
  target_calories: number;
  recommended_protein_g: number;
  recommended_carbs_g: number;
  recommended_fat_g: number;
}

export interface UserProfile {
  name: string;
  gender: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg?: number;
  activityLevel: ActivityLevel;
  dietaryGoal: DietaryGoal;
  bmr: number;
  tdee: number;
  targetCalories: number;
  targetProteinGrams: number;
  targetCarbsGrams: number;
  targetFatGrams: number;
  waterGoalMl: number;
  allergies: string[];
  // Clinical additions from Backend
  doesSports?: boolean;
  sportsDaysPerWeek?: number;
  calculationBasis?: CalculationBasis;
  hasDiabetes?: boolean;
  hasCholesterol?: boolean;
  hasHypertension?: boolean;
  hasB12Deficiency?: boolean;
  hasIronDeficiency?: boolean;
  hasMagnesiumDeficiency?: boolean;
  bmrFormulaUsed?: string;
  idealWeightKg?: number;
  adjustedWeightKg?: number | null;
  practicalBmr?: number;
  practicalTdee?: number;
  recommendedWaterMl?: number;
  bmi?: number;
  // Cal AI & Calz Onboarding Wizard additions
  weeklyPaceKg?: number;
  dailyMealsCount?: number;
  firstMealTime?: string;
  lastMealTime?: string;
  weekendFlexibility?: boolean;
  dietType?: string;
  mainObstacles?: string[];
}

export type DietPlanSlotId =
  | 'breakfast'
  | 'snack1'
  | 'lunch'
  | 'snack2'
  | 'dinner'
  | 'snack3';

export interface DietPlanExchange {
  foodId: string;
  label: string;
  portions: number;
}

export interface DietPlanSlot {
  slotId: DietPlanSlotId;
  label: string;
  time: string;
  targetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  exchanges: DietPlanExchange[];
  instructions: string[];
}

export type PlanIntensity = 'light' | 'moderate' | 'aggressive';
export type PlanProteinLevel = 'standard' | 'high' | 'extra_high';

export interface DietPlan {
  id: string;
  createdAt: string;
  title: string;
  targetKcal: number;
  presetKcal: number;
  summary: string;
  tips: string[];
  styleNote?: string | null;
  intensity?: PlanIntensity;
  proteinLevel?: PlanProteinLevel;
  slots: DietPlanSlot[];
  aiAvailable: boolean;
  model: string;
}

export interface ActivePlanChatContextSlot {
  slotId: DietPlanSlotId;
  label: string;
  time: string;
  instructions: string[];
  targetKcal: number;
  done: boolean;
}

export interface ActivePlanChatContext {
  title: string;
  targetKcal: number;
  slots: ActivePlanChatContextSlot[];
}

export interface UserDietContext {
  targetCalories: number;
  consumedCalories: number;
  remainingCalories: number;
  consumedProtein: number;
  targetProtein: number;
  consumedCarbs: number;
  targetCarbs: number;
  consumedFat: number;
  targetFat: number;
  waterIntakeMl: number;
  waterGoalMl: number;
  goal: string;
  currentWeightKg: number;
  targetWeightKg?: number;
  bmr: number;
  recentMealNames?: string[];
  activePlan?: ActivePlanChatContext;
}

export interface PlanSwapAction {
  slotId: DietPlanSlotId;
  instructions: string[];
  reason?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  timestamp: string;
  isMedicalWarning?: boolean;
  safety_flag_triggered?: boolean;
  suggestedMeal?: SuggestedMealAction;
  suggestedMealAdded?: boolean;
  planSwap?: PlanSwapAction;
  planSwapApplied?: boolean;
}

export interface MealPlanDay {
  dayName: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  snacks: string[];
  targetCalories: number;
}

export interface MealRecipe {
  id: string;
  title: string;
  description: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  portionGrams?: number;
  tags: string[];
  allergens?: ('lactose' | 'gluten' | 'peanut' | 'egg' | 'seafood')[];
  dietTypes?: (
    | 'vegetarian'
    | 'vegan'
    | 'keto'
    | 'low_carb'
    | 'balanced'
    | 'high_protein'
    | 'mediterranean'
  )[];
}

export interface DayPlan {
  dayId: string;
  dayName: string;
  dayShort: string;
  dayOfMonth: number;
  monthName: string;
  isToday: boolean;
  breakfast: MealRecipe;
  lunch: MealRecipe;
  dinner: MealRecipe;
  snack: MealRecipe;
}

export interface BackendUser {
  id: number;
  username: string;
  email: string;
  is_onboarded: boolean;
  is_active?: boolean;
  created_at?: string;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type?: string;
  expires_in?: number;
  user?: BackendUser | null;
}

export interface BackendProfile {
  user_id: number;
  full_name?: string | null;
  weight_kg: number;
  height_cm: number;
  age: number;
  gender: 'male' | 'female' | string;
  does_sports: boolean;
  sports_days_per_week: number;
  activity_level: ActivityLevel | string;
  activity_factor: number;
  goal: DietaryGoal | string;
  calculation_basis: CalculationBasis | string;
  has_diabetes: boolean;
  has_cholesterol: boolean;
  has_hypertension: boolean;
  has_b12_deficiency?: boolean;
  has_iron_deficiency?: boolean;
  has_magnesium_deficiency?: boolean;
  bmi: number;
  is_obese?: boolean;
  bmr_formula_used: string;
  bmr: number;
  tdee: number;
  ideal_bmi_for_age: number;
  ideal_weight_kg: number;
  ideal_bmr: number;
  ideal_tdee: number;
  adjusted_weight_kg?: number | null;
  practical_bmr?: number | null;
  practical_tdee?: number | null;
  recommended_water_ml?: number;
  target_calories: number;
  recommended_protein_g: number;
  recommended_carbs_g: number;
  recommended_fat_g: number;
  updated_at?: string;
}

export interface ProfileUpdatePayload extends BMRCalculationRequest {
  full_name?: string;
}

export interface BackendFoodSearchItem {
  id: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  defaultGrams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  allergens?: string[];
  source?: string;
}

export interface ChatHistoryResponse {
  session_id: string | null;
  messages: ChatMessage[];
}
