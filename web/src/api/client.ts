import type {
  BMRCalculationRequest,
  BMRCalculationResponse,
  BarcodeScanResponse,
  ChatHistoryResponse,
  ChatResponse,
  ClinicalRisksPayload,
  DietPlan,
  DietPlanGenerateRequest,
  DietPlanRegenerateSlotRequest,
  DietPlanSlot,
  ExchangeCalculationResponse,
  ExtractProfileResponse,
  FoodSearchResponse,
  FoodsCatalogResponse,
  HealthResponse,
  MealDeleteResponse,
  MealDistributionResponse,
  MealLogCreate,
  MealLogRead,
  MealPlanDay,
  MealSlotId,
  MenuPolishResponse,
  ProfileRead,
  ProfileUpdateRequest,
  RecognitionResponse,
  SuggestedMeal,
  TelemetryEntry,
  TodayMealsResponse,
  TokenResponse,
  UserDietContext,
  UserRead,
} from './types';

const STORAGE_ACCESS = 'dietai_access_token';
const STORAGE_REFRESH = 'dietai_refresh_token';
const STORAGE_API_BASE = 'dietai_api_base_url';

type TelemetryListener = (entry: TelemetryEntry) => void;
let telemetryListener: TelemetryListener | null = null;

export function setTelemetryListener(listener: TelemetryListener | null) {
  telemetryListener = listener;
}

export function getApiBaseUrl(): string {
  const saved = localStorage.getItem(STORAGE_API_BASE);
  if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  return '/api/v1';
}

export function setApiBaseUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  if (!clean || clean === '/api/v1') {
    localStorage.removeItem(STORAGE_API_BASE);
  } else {
    localStorage.setItem(STORAGE_API_BASE, clean);
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem(STORAGE_ACCESS);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(STORAGE_REFRESH);
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(STORAGE_ACCESS, access);
  localStorage.setItem(STORAGE_REFRESH, refresh);
}

export function clearTokens() {
  localStorage.removeItem(STORAGE_ACCESS);
  localStorage.removeItem(STORAGE_REFRESH);
}

async function rawRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  auth = true,
  isRetry = false
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const started = performance.now();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  let parsed: unknown = null;

  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const durationMs = Math.round(performance.now() - started);
    telemetryListener?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString('tr-TR'),
      method,
      endpoint: path,
      status: 0,
      ok: false,
      durationMs,
      requestBody: sanitizeTelemetryBody(body),
      responseBody: { error: err instanceof Error ? err.message : 'Network error' },
    });
    throw new Error('Backend sunucusuna ulaşılamadı. FastAPI (:8000) çalışıyor mu?');
  }

  const text = await res.text();
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  const durationMs = Math.round(performance.now() - started);
  telemetryListener?.({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('tr-TR'),
    method,
    endpoint: path,
    status: res.status,
    ok: res.ok,
    durationMs,
    serverProcessMs: res.headers.get('X-Process-Time-Ms'),
    requestId: res.headers.get('X-Request-ID'),
    requestBody: sanitizeTelemetryBody(body),
    responseBody: parsed,
  });

  if (res.status === 401 && auth && !isRetry && getRefreshToken()) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return rawRequest<T>(method, path, body, auth, true);
    }
  }

  if (!res.ok) {
    const detail =
      parsed && typeof parsed === 'object' && 'detail' in parsed
        ? String((parsed as { detail: unknown }).detail)
        : `HTTP ${res.status}`;
    const apiErr = new Error(detail) as Error & { status?: number };
    apiErr.status = res.status;
    throw apiErr;
  }

  return parsed as T;
}

function sanitizeTelemetryBody(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;
  const clone = { ...(body as Record<string, unknown>) };
  if (typeof clone.image_base64 === 'string' && clone.image_base64.length > 120) {
    clone.image_base64 = `${clone.image_base64.slice(0, 60)}... (${clone.image_base64.length} chars)`;
  }
  if (typeof clone.password === 'string') {
    clone.password = '••••••••';
  }
  return clone;
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshTokens(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  const refresh = getRefreshToken();
  if (!refresh) return false;
  refreshPromise = (async () => {
    try {
      const data = await rawRequest<TokenResponse>(
        'POST',
        '/auth/refresh',
        { refresh_token: refresh },
        false,
        true
      );
      setTokens(data.access_token, data.refresh_token);
      return true;
    } catch {
      clearTokens();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export const api = {
  health: () => rawRequest<HealthResponse>('GET', '/health', undefined, false),

  register: async (payload: { username: string; email: string; password: string }) => {
    const data = await rawRequest<TokenResponse>('POST', '/auth/register', payload, false);
    setTokens(data.access_token, data.refresh_token);
    return data;
  },

  login: async (payload: { username_or_email: string; password: string }) => {
    const data = await rawRequest<TokenResponse>('POST', '/auth/login', payload, false);
    setTokens(data.access_token, data.refresh_token);
    return data;
  },

  refresh: async () => {
    const refresh_token = getRefreshToken();
    if (!refresh_token) throw new Error('Refresh token bulunamadı.');
    const data = await rawRequest<TokenResponse>('POST', '/auth/refresh', { refresh_token }, false, true);
    setTokens(data.access_token, data.refresh_token);
    return data;
  },

  me: () => rawRequest<UserRead>('GET', '/auth/me'),

  getMyProfile: () => rawRequest<ProfileRead>('GET', '/users/me/profile'),

  updateMyProfile: (payload: ProfileUpdateRequest) =>
    rawRequest<ProfileRead>('PUT', '/users/me/profile', payload),

  calculateBmr: (payload: BMRCalculationRequest) =>
    rawRequest<BMRCalculationResponse>('POST', '/nutrition/calculate-bmr', payload),

  getFoodsCatalog: () => rawRequest<FoodsCatalogResponse>('GET', '/nutrition/foods', undefined, false),

  calculateExchanges: (payload: {
    exchange_counts: Record<string, number>;
    clinical_risks?: ClinicalRisksPayload;
    target_kcal?: number;
    custom_macros?: Record<string, { label?: string; carb: number; protein: number; fat: number }>;
  }) => rawRequest<ExchangeCalculationResponse>('POST', '/nutrition/calculate-exchanges', payload),

  distributeMeals: (payload: {
    exchange_counts: Record<string, number>;
    meal_matrix?: Record<string, Record<string, number>>;
    auto_distribute: boolean;
    custom_macros?: Record<string, { label?: string; carb: number; protein: number; fat: number }>;
  }) => rawRequest<MealDistributionResponse>('POST', '/nutrition/distribute-meals', payload),

  getMealPlan: () => rawRequest<MealPlanDay[]>('GET', '/nutrition/meal-plan'),

  generateDietPlan: (payload: DietPlanGenerateRequest = {}) =>
    rawRequest<DietPlan>('POST', '/diet-plan/generate', payload),

  getActiveDietPlan: async (): Promise<DietPlan | null> => {
    if (!getAccessToken()) return null;
    try {
      return await rawRequest<DietPlan>('GET', '/diet-plan/active');
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 404) {
        return null;
      }
      throw err;
    }
  },

  regenerateDietPlanSlot: (payload: DietPlanRegenerateSlotRequest) =>
    rawRequest<DietPlanSlot>('POST', '/diet-plan/regenerate-slot', payload),

  analyzePhoto: (payload: { image_base64: string; meal_type?: 'breakfast' | 'lunch' | 'dinner' | 'snack' }) =>
    rawRequest<RecognitionResponse>('POST', '/nutrition/analyze-photo', payload),

  scanCode: (code: string) =>
    rawRequest<BarcodeScanResponse>('POST', '/nutrition/scan-code', { code }),

  createMealLog: (payload: MealLogCreate) =>
    rawRequest<MealLogRead>('POST', '/nutrition/meals', payload),

  getTodayMeals: () =>
    rawRequest<TodayMealsResponse>('GET', '/nutrition/meals/today'),

  deleteMealLog: (mealId: number) =>
    rawRequest<MealDeleteResponse>('DELETE', `/nutrition/meals/${mealId}`),

  searchFoods: (query: string, limit = 10) => {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return rawRequest<FoodSearchResponse>(
      'GET',
      `/nutrition/search?${params.toString()}`,
      undefined,
      false
    );
  },

  streamChatMessage: async (
    payload: {
      message: string;
      user_context?: UserDietContext;
      session_id?: string | null;
    },
    onDelta: (accumulatedText: string) => void
  ): Promise<ChatResponse> => {
    const baseUrl = getApiBaseUrl();
    const makeHeaders = (): Record<string, string> => {
      const h: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      };
      const token = getAccessToken();
      if (token) h.Authorization = `Bearer ${token}`;
      return h;
    };

    const started = performance.now();
    const emitStreamTelemetry = (status: number, ok: boolean, responseBody: unknown, res?: Response) => {
      telemetryListener?.({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('tr-TR'),
        method: 'POST',
        endpoint: '/chat/stream',
        status,
        ok,
        durationMs: Math.round(performance.now() - started),
        serverProcessMs: res?.headers.get('X-Process-Time-Ms') ?? null,
        requestId: res?.headers.get('X-Request-ID') ?? null,
        requestBody: sanitizeTelemetryBody(payload),
        responseBody,
      });
    };

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/stream`, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify(payload),
      });
      if (res.status === 401 && getRefreshToken()) {
        const refreshed = await tryRefreshTokens();
        if (refreshed) {
          res = await fetch(`${baseUrl}/chat/stream`, {
            method: 'POST',
            headers: makeHeaders(),
            body: JSON.stringify(payload),
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      emitStreamTelemetry(0, false, { error: msg });
      throw err;
    }

    if (res.status === 404 || !res.body) {
      const fallback = await rawRequest<ChatResponse>('POST', '/chat/message', payload);
      onDelta(fallback.content);
      return fallback;
    }

    if (!res.ok) {
      emitStreamTelemetry(res.status, false, { error: `Chat stream HTTP ${res.status}` }, res);
      throw new Error(`Chat stream HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let finalMeta: Partial<ChatResponse> & { suggested_meal?: SuggestedMeal | null } = {};

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const str = line.slice(5).trim();
      if (!str || str === '[DONE]') return;
      try {
        const evt = JSON.parse(str);
        if (evt.error) throw new Error(String(evt.error));
        if (typeof evt.delta === 'string' && evt.delta) {
          accumulated += evt.delta;
          onDelta(accumulated);
        }
        if (evt.session_id) finalMeta.session_id = evt.session_id;
        if (evt.model) finalMeta.model = evt.model;
        if (evt.suggestedMeal !== undefined) finalMeta.suggestedMeal = evt.suggestedMeal;
        if (evt.suggested_meal !== undefined) finalMeta.suggested_meal = evt.suggested_meal;
        if (evt.done) {
          finalMeta = { ...finalMeta, ...evt };
        }
      } catch (err) {
        if (err instanceof Error && err.message !== 'Unexpected end of JSON input' && !err.message.includes('JSON')) {
          throw err;
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          processLine(rawLine);
        }
      }
      if (buffer.trim()) {
        processLine(buffer);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stream error';
      emitStreamTelemetry(res.status, false, { error: msg }, res);
      throw err;
    }

    const finalContent =
      typeof finalMeta.content === 'string' && finalMeta.content.trim()
        ? finalMeta.content.trim()
        : accumulated.trim();
    const suggestedMeal = finalMeta.suggestedMeal ?? finalMeta.suggested_meal ?? null;

    emitStreamTelemetry(res.status, true, { ...finalMeta, content_length: finalContent.length }, res);

    return {
      id: finalMeta.id ?? `assistant-${Date.now()}`,
      sender: 'assistant',
      content: finalContent,
      timestamp: finalMeta.timestamp ?? new Date().toISOString(),
      session_id: finalMeta.session_id ?? payload.session_id ?? '',
      safety_flag_triggered: Boolean(finalMeta.safety_flag_triggered),
      isMedicalWarning: Boolean(finalMeta.isMedicalWarning || finalMeta.safety_flag_triggered),
      suggestedMeal,
      model: finalMeta.model ?? 'local-llm',
      ai_available: finalMeta.ai_available ?? true,
    };
  },

  getChatHistory: (sessionId?: string | null) => {
    const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
    return rawRequest<ChatHistoryResponse>('GET', `/chat/history${query}`);
  },

  clearChatHistory: (sessionId?: string | null) => {
    const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
    return rawRequest<{ deleted_turns: number }>('DELETE', `/chat/history${query}`);
  },

  polishMenu: (payload: {
    meal_matrix: Record<string, Record<string, number>>;
    slot_id?: MealSlotId;
    target_kcal?: number;
    gender?: 'male' | 'female';
    age?: number;
    clinical_risks?: Record<string, boolean>;
    custom_style_note?: string;
  }) => rawRequest<MenuPolishResponse>('POST', '/chat/polish-menu', payload),

  extractProfile: (text: string) =>
    rawRequest<ExtractProfileResponse>('POST', '/chat/extract-profile', { text }),
};
