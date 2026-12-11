export type TabKey = 'dashboard' | 'plan' | 'camera' | 'chat' | 'profile';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type DietaryGoal = 'weight_loss' | 'muscle_gain' | 'maintenance';
export type CalculationBasis = 'current' | 'ideal' | 'adjusted';
export type MealSlotId = 'breakfast' | 'snack1' | 'lunch' | 'snack2' | 'dinner' | 'snack3';

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  version: string;
  chat_store: string;
  ai_service_reachable: boolean;
}

export interface UserRead {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
  is_onboarded: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserRead;
}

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

export interface ProfileUpdateRequest extends BMRCalculationRequest {
  full_name?: string;
}

export interface BMRCalculationResponse {
  bmi: number;
  bmi_category: string;
  is_obese: boolean;
  bmr_formula_used: string;
  bmr: number;
  tdee: number;
  activity_level: string;
  activity_factor: number;
  ideal_bmi_for_age: number;
  ideal_bmi_age_range: string;
  ideal_weight_kg: number;
  ideal_bmr: number;
  ideal_tdee: number;
  adjusted_weight_kg: number | null;
  practical_bmr: number;
  practical_tdee: number;
  practical_bmr_formula: string;
  recommended_water_ml: number;
  clinical_risk_notes: string[];
  calculation_basis: CalculationBasis;
  target_calories: number;
  recommended_protein_g: number;
  recommended_carbs_g: number;
  recommended_fat_g: number;
}

export interface ProfileRead {
  user_id: number;
  full_name?: string | null;
  weight_kg: number;
  height_cm: number;
  age: number;
  gender: 'male' | 'female';
  does_sports: boolean;
  sports_days_per_week: number;
  activity_level: string;
  activity_factor: number;
  goal: DietaryGoal;
  calculation_basis: CalculationBasis;
  has_diabetes: boolean;
  has_cholesterol: boolean;
  has_hypertension: boolean;
  has_b12_deficiency: boolean;
  has_iron_deficiency: boolean;
  has_magnesium_deficiency: boolean;
  bmi: number;
  is_obese: boolean;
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
  recommended_water_ml: number;
  target_calories: number;
  recommended_protein_g: number;
  recommended_carbs_g: number;
  recommended_fat_g: number;
  updated_at: string;
}

export interface ClinicalRisksPayload {
  diabetes: boolean;
  cholesterol: boolean;
  hypertension: boolean;
  b12: boolean;
  iron: boolean;
  magnesium: boolean;
}

export interface FoodExchangeItem {
  id: string;
  label: string;
  category: string;
  carb: number;
  protein: number;
  fat: number;
  kcal: number;
  color_hex: string;
}

export interface MealSlotInfo {
  id: MealSlotId;
  short_label: string;
  full_label: string;
  default_time: string;
}

export interface CaloriePresetInfo {
  kcal: number;
  label: string;
  exchange_counts: Record<string, number>;
}

export interface ClinicalRiskDescriptor {
  id: keyof ClinicalRisksPayload;
  label: string;
  quick_note: string;
  is_deficiency: boolean;
}

export interface FoodsCatalogResponse {
  foods: FoodExchangeItem[];
  meal_slots: MealSlotInfo[];
  calorie_presets: CaloriePresetInfo[];
  clinical_risks: ClinicalRiskDescriptor[];
}

export interface FoodExchangeWarning {
  food_id: string;
  text: string;
  is_positive: boolean;
}

export interface ExchangeCalculationResponse {
  kcal: number;
  carb: number;
  protein: number;
  fat: number;
  carb_kcal: number;
  protein_kcal: number;
  fat_kcal: number;
  carb_pct: number;
  protein_pct: number;
  fat_pct: number;
  remaining_kcal?: number | null;
  warnings: FoodExchangeWarning[];
}

export interface MealSlotFoodItem {
  food_id: string;
  label: string;
  portions: number;
  percentage: number;
  kcal: number;
  color_hex: string;
}

export interface MealSlotBreakdown {
  slot_id: MealSlotId;
  short_label: string;
  full_label: string;
  default_time: string;
  total_portions: number;
  total_kcal: number;
  items: MealSlotFoodItem[];
}

export interface MealDistributionResponse {
  meal_matrix: Record<string, Record<string, number>>;
  slots: MealSlotBreakdown[];
  remaining_pool: Record<string, number>;
  totals: {
    kcal: number;
    carb: number;
    protein: number;
    fat: number;
  };
}

export interface MealPlanDay {
  dayName: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  snacks: string[];
  targetCalories: number;
}

export interface DietPlanExchange {
  food_id: string;
  label: string;
  portions: number;
}

export interface DietPlanSlot {
  slot_id: MealSlotId;
  label: string;
  time: string;
  target_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  exchanges: DietPlanExchange[];
  instructions: string[];
}

export interface DietPlan {
  id: string;
  created_at: string;
  title: string;
  target_kcal: number;
  preset_kcal: number;
  summary: string;
  tips: string[];
  style_note?: string | null;
  slots: DietPlanSlot[];
  ai_available: boolean;
  model: string;
}

export interface DietPlanGenerateRequest {
  target_kcal?: number;
  style_note?: string;
  gender?: 'male' | 'female';
  age?: number;
  clinical_risks?: Record<string, boolean>;
}

export interface DietPlanRegenerateSlotRequest {
  plan: DietPlan;
  slot_id: MealSlotId;
  style_note?: string;
}

export interface ActivePlanChatSlot {
  slotId: MealSlotId;
  label: string;
  time: string;
  instructions: string[];
  targetKcal: number;
  done: boolean;
}

export interface ActivePlanChatContext {
  title: string;
  targetKcal: number;
  slots: ActivePlanChatSlot[];
}

export interface NutritionalInfo {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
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
  allergens?: string[] | null;
  ingredients?: IngredientEstimate[] | null;
}

export interface RecognitionResponse {
  timestamp: string;
  plateName?: string | null;
  detectedFoods: FoodItemDetection[];
  totalNutrition: NutritionalInfo;
  disclaimer: string;
}

export interface BarcodeScanResponse {
  barcode: string;
  resolved_code: string;
  source: string;
  imageUrl?: string | null;
  detection: FoodItemDetection;
  disclaimer: string;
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

export interface SuggestedMeal {
  name: string;
  portionGrams: number;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
}

export interface ChatResponse {
  id: string;
  sender: 'assistant';
  content: string;
  timestamp: string;
  session_id: string;
  safety_flag_triggered: boolean;
  isMedicalWarning: boolean;
  suggestedMeal?: SuggestedMeal | null;
  model?: string | null;
  ai_available: boolean;
}

export interface ChatHistoryMessage {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  timestamp: string;
  safety_flag_triggered?: boolean;
  isMedicalWarning?: boolean;
  suggestedMeal?: SuggestedMeal | null;
  model?: string | null;
  ai_available?: boolean;
  workflowStage?: 1 | 2 | 3 | 4;
  isWelcome?: boolean;
}

export interface ChatHistoryResponse {
  session_id?: string | null;
  messages: ChatHistoryMessage[];
}

export interface MenuPolishResponse {
  meals: Record<string, string[]>;
  suggested_notes?: string | null;
  model: string;
  ai_available: boolean;
}

export interface ExtractProfileResponse {
  full_name?: string | null;
  gender?: 'male' | 'female' | null;
  age?: number | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  activity_factor?: number | null;
  goal?: DietaryGoal | null;
  has_diabetes: boolean;
  has_cholesterol: boolean;
  has_hypertension: boolean;
  has_b12_deficiency: boolean;
  has_iron_deficiency: boolean;
  has_magnesium_deficiency: boolean;
  model: string;
  ai_available: boolean;
}

export interface MealFoodItemCreate {
  food_name: string;
  portion_grams?: number;
  confidence_score?: number;
  calories?: number;
  protein_grams?: number;
  carbs_grams?: number;
  fat_grams?: number;
  fiber_grams?: number;
}

export interface MealLogCreate {
  name: string;
  meal_type?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | string;
  portion_grams?: number;
  calories: number;
  protein_grams: number;
  carbs_grams: number;
  fat_grams: number;
  fiber_grams?: number;
  items?: MealFoodItemCreate[] | null;
}

export interface MealLogRead {
  id: number;
  name: string;
  meal_type: string;
  portion_grams: number;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  total_fiber_g: number;
  logged_at: string;
}

export interface TodayMealsResponse {
  date: string;
  meals: MealLogRead[];
  totals: NutritionalInfo;
}

export interface MealDeleteResponse {
  deleted: boolean;
  id: number;
}

export interface FoodSearchItem {
  id: string;
  name: string;
  category: string;
  default_grams: number;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  fiber_per_100g?: number;
  allergens: string[];
  source: string;
}

export interface FoodSearchResponse {
  query: string;
  items: FoodSearchItem[];
}

export interface LoggedMeal {
  id: string;
  backendId?: number;
  name: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  portionGrams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  loggedAt: string;
}

export interface TelemetryEntry {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  status: number;
  ok: boolean;
  durationMs: number;
  serverProcessMs?: string | null;
  requestId?: string | null;
  requestBody?: unknown;
  responseBody?: unknown;
}
