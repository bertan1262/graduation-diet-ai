import {
  RecognitionResponse,
  ChatMessage,
  UserDietContext,
  MealPlanDay,
  BMRCalculationRequest,
  BMRCalculationResponse,
} from '../types';
import { useDietStore } from '../store/useDietStore';
import { secureStorage } from './secureStorage';

const DEFAULT_DEV_API_URL = 'http://localhost:8000/api/v1';
const DEFAULT_PROD_API_URL = 'https://api.dietai.app/api/v1';

/**
 * Resolves the API Base URL and strictly enforces HTTPS in production builds (!__DEV__).
 * In development (__DEV__), local HTTP URLs (localhost / 192.168.x.x) are permitted for LAN testing.
 */
export const resolveApiBaseUrl = (): string => {
  const isDevEnv = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
  const rawEnvUrl = (
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    ''
  ).trim();

  if (!rawEnvUrl) {
    return isDevEnv ? DEFAULT_DEV_API_URL : DEFAULT_PROD_API_URL;
  }

  // Strip trailing slash for consistent endpoint concatenation
  const normalizedUrl = rawEnvUrl.replace(/\/+$/, '');

  if (!isDevEnv) {
    const isInsecureHttp = normalizedUrl.startsWith('http://');
    const isLoopback =
      normalizedUrl.includes('localhost') ||
      normalizedUrl.includes('127.0.0.1') ||
      normalizedUrl.includes('10.0.2.2');

    if (isInsecureHttp || isLoopback) {
      console.warn(
        '[Security] Insecure HTTP or loopback API URL detected in production build. Enforcing secure production URL.'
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

/**
 * Rotates the access token using the hardware-stored refresh token.
 * Returns true on success; clears the stale session on any failure.
 */
async function tryRefreshSession(): Promise<boolean> {
  const refreshToken = await secureStorage.getRefreshToken();
  if (!refreshToken) return false;
  try {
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
        return true;
      }
    }
    await secureStorage.clearAuthToken();
    return false;
  } catch {
    await secureStorage.clearAuthToken();
    return false;
  }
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
      },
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
      },
    },
  ],
  totalNutrition: {
    calories: 482,
    proteinGrams: 61.0,
    carbsGrams: 28.4,
    fatGrams: 12.6,
  },
  disclaimer:
    'Porsiyon ve kalori tahminleri yapay zekâ modelince yapılmıştır; tıbbi tanı veya reçete yerine geçmez.',
};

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
  },

  async clearSessionTokens(): Promise<void> {
    await secureStorage.clearAuthToken();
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
        90000
      );

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }
      return await response.json();
    } catch (err) {
      console.warn('[analyzeFoodImage] Live API failed:', err);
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
      return {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        content: generateContextualMockDietitianReply(messageText, context),
        timestamp: new Date().toISOString(),
      };
    }

    try {
      const baseUrl = resolveApiBaseUrl();
      const response = await authorizedFetch(
        `${baseUrl}/chat/message`,
        {
          method: 'POST',
          body: JSON.stringify({ message: messageText, user_context: context }),
        },
        120000
      );

      if (!response.ok) {
        throw new Error(`Chat API error: ${response.status}`);
      }
      const data: ChatMessage = await response.json();
      const isWarning = Boolean(
        data.isMedicalWarning || data.safety_flag_triggered || medicalTriggered
      );
      return {
        ...data,
        isMedicalWarning: isWarning,
        safety_flag_triggered: isWarning,
      };
    } catch (err) {
      console.warn('[sendChatMessage] Live API failed:', err);
      throw err;
    }
  },

  /**
   * Streams assistant tokens live from POST /chat/stream via XMLHttpRequest SSE parsing
   * (native on React Native iOS/Android Hermes). Automatically falls back to /chat/message
   * if the server does not expose /chat/stream.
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
    const headers = await buildRequestHeaders();

    return new Promise<ChatMessage>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${baseUrl}/chat/stream`, true);
      xhr.timeout = 120000;
      Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

      let seenLength = 0;
      let sseBuffer = '';
      let accumulated = '';
      let finalId = `assistant-${Date.now()}`;
      let finalWarning = medicalTriggered;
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
            if (typeof evt.delta === 'string' && evt.delta.length > 0) {
              accumulated += evt.delta;
              onDelta(accumulated);
            }
            if (evt.done) {
              if (evt.id) finalId = String(evt.id);
              if (evt.isMedicalWarning || evt.safety_flag_triggered) {
                finalWarning = true;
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
        const nextText = xhr.responseText || '';
        if (nextText.length > seenLength) {
          processChunk(nextText.slice(seenLength));
        }
        if (sseBuffer.trim()) {
          processChunk('\n');
        }

        if (xhr.status === 404) {
          // Older backend without /chat/stream -> fall back cleanly to /chat/message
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
          });
        } else {
          reject(new Error(streamError || `Chat stream error: HTTP ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during chat stream'));
      xhr.ontimeout = () => reject(new Error('Chat stream timed out'));

      xhr.send(JSON.stringify({ message: messageText, user_context: context }));
    });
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
        const headers = await buildRequestHeaders();
        const response = await fetchWithTimeout(
          `${baseUrl}/nutrition/calculate-bmr`,
          {
            method: 'POST',
            headers,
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

/**
 * Deterministic offline dietary assistant responder with client context awareness
 */
export function generateContextualMockDietitianReply(
  userPrompt: string,
  context?: UserDietContext
): string {
  const query = userPrompt.toLowerCase();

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

  if (query.includes('protein')) {
    const remainingProtein = Math.max(0, proteinTarget - consumedProtein);
    return `Günlük protein hedefiniz **${proteinTarget}g**; şu ana kadar **${consumedProtein}g** tükettiniz. Kalan **${remainingProtein}g** proteini tamamlamak için:\n\n• **Izgara Somon / Tavuk Göğsü** (150g ~ 35g protein)\n• **Lor Peynirli Omlet** (2 yumurta + 50g lor ~ 22g protein)\n• **Süzme Yoğurt & Kinoa Kasesi** (~ 15g protein)\n\nÖğünlerinize ekleyerek hedefinizi rahatça yakalayabilirsiniz! 🍗🥚`;
  }

  if (query.includes('su') || query.includes('hidrasyon')) {
    const remainingWater = Math.max(0, waterGoal - waterIntake);
    return `Harika bir konu! Günlük su hedefiniz **${waterGoal} ml**, şu ana kadar kaydedilen miktar: **${waterIntake} ml**.\n\nHedefe ulaşmak için yaklaşık **${remainingWater} ml** daha su içmeniz metabolizma hızınızı ve tokluk kontrolünüzü destekleyecektir. Küçük yudumlarla gün içine yaymayı unutmayın! 💧`;
  }

  if (
    query.includes('kalori') ||
    query.includes('kilo') ||
    query.includes('bmr') ||
    query.includes('hedef')
  ) {
    return `Mevcut beslenme profiliniz:\n\n• **Günlük Hedef:** ${targetCals} kcal (${goalStr})\n• **Tüketilen:** ${consumedCals} kcal\n• **Kalan Kalori Hakkı:** ${remainingCals} kcal\n• **BMR (Bazal Metabolizma):** ${context?.bmr ?? 1750} kcal\n\nKalan bütçenizi lifli sebzeler ve kaliteli proteinlerle dengeli şekilde kullanabilirsiniz! 🔥`;
  }

  if (query.includes('akşam') || query.includes('gece')) {
    return `Akşam saatlerinde sindirimi kolay, glisemik indeksi düşük alternatifler uyku kalitenizi ve gece yağ yakımını destekler.\n\nKalan **${remainingCals} kcal** bütçeniz için önerilerim:\n• **Buharda Brokoli & Fırın Somon** (Hafif ve omega-3 zengini)\n• **Zeytinyağlı Enginar veya Taze Fasulye** eşliğinde cacık\n• **Izgara Hindi Göğsü ve Roka Salatası** 🥗🐟`;
  }

  if (query.includes('kahvaltı') || query.includes('sabah')) {
    return `Güne kan şekerini dengede tutan protein ağırlıklı bir kahvaltıyla başlamak gün boyu gereksiz atıştırma isteklerini sıfırlar.\n\nÖrnek dengeli tabak:\n• 2 adet haşlanmış veya çırpılmış yumurta 🍳\n• Çeyrek avokado ve bol dereotu/maydanoz\n• 30g lor veya sepet peyniri\n• İsteğe bağlı 1 dilim tam buğday ekmeği! 🥑`;
  }

  if (
    query.includes('tatlı') ||
    query.includes('şeker') ||
    query.includes('kriz') ||
    query.includes('ara öğün')
  ) {
    return `Tatlı veya atıştırmalık krizlerinde kalori dengenizi bozmadan keyif alabileceğiniz temiz alternatifler:\n\n• **Tarçınlı Yeşil Elma Dilimleri:** Tarçın kan şekerini anında dengeler 🍏\n• **1-2 Kare Bitter Çikolata (%80+)** ve 5-6 adet çiğ badem 🍫\n• **Kakaolu Chia Puding:** Yoğurt veya badem sütüyle hazırlanmış hafif ara öğün! ✨`;
  }

  if (query.includes('kahve') || query.includes('kafein')) {
    return `Filtre kahve veya sade Türk kahvesi neredeyse 0 kaloridir ve metabolizma hızını geçici olarak %3-5 artırabilir. Ancak şuruplu veya kremalı kahveler farkında olmadan 250-400 kcal ekleyebilir. Sade veya az yağlı sütle tercih etmek en idealidir! ☕`;
  }

  return `Beslenme ve makro hedeflerinizi titizlikle takip ediyorum! Günlük ${targetCals} kcal bütçenizde kalan **${remainingCals} kcal** hakkınızı temiz gıdalarla değerlendirebilirsiniz. Öğün fikirleri, besin kalori değerleri veya alternatif tarifler için dilediğinizi sorabilirsiniz. 🥑✨`;
}
