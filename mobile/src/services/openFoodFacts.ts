import { FoodItemDetection } from '../types';
import { apiService, resolveApiBaseUrl } from './api';

export interface OpenFoodFactsProduct {
  barcode: string;
  name: string;
  brand?: string;
  imageUrl?: string;
  servingGrams: number;
  nutrition: {
    calories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatGrams: number;
    fiberGrams?: number;
  };
}

// Built-in offline fallback database for popular Turkish & global packaged foods (ensures 100% demo stability)
export const MOCK_BARCODE_PRODUCTS: Record<string, OpenFoodFactsProduct> = {
  '8690637012345': {
    barcode: '8690637012345',
    name: 'Sütaş Protein Sütü (330ml - Çikolatalı)',
    brand: 'Sütaş',
    imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=600&q=80',
    servingGrams: 330,
    nutrition: { calories: 198, proteinGrams: 26.4, carbsGrams: 14.8, fatGrams: 1.6, fiberGrams: 0.5 },
  },
  '8690504123456': {
    barcode: '8690504123456',
    name: 'Züber Fıstık Ezmeli Meyve Barı (40g)',
    brand: 'Züber',
    imageUrl: 'https://images.unsplash.com/photo-1622484214647-758b9cf2a255?auto=format&fit=crop&w=600&q=80',
    servingGrams: 40,
    nutrition: { calories: 154, proteinGrams: 4.8, carbsGrams: 21.0, fatGrams: 5.8, fiberGrams: 3.2 },
  },
  '8690526012345': {
    barcode: '8690526012345',
    name: 'Pınar Protein Süt (500ml - Vanilyalı)',
    brand: 'Pınar',
    imageUrl: 'https://images.unsplash.com/photo-1528750997573-59b89d56f4f7?auto=format&fit=crop&w=600&q=80',
    servingGrams: 500,
    nutrition: { calories: 250, proteinGrams: 30.0, carbsGrams: 22.5, fatGrams: 2.5, fiberGrams: 0 },
  },
  '8690574001234': {
    barcode: '8690574001234',
    name: 'Eti Lifalif Yulaf Ezmesi (100g)',
    brand: 'Eti Lifalif',
    imageUrl: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=600&q=80',
    servingGrams: 100,
    nutrition: { calories: 356, proteinGrams: 12.5, carbsGrams: 60.0, fatGrams: 7.0, fiberGrams: 9.5 },
  },
};


/**
 * Queries the DietAI Backend (`POST /api/v1/nutrition/scan-code`) first so both Barcodes
 * (EAN-13/UPC) and QR codes (GS1 Digital Link URLs & JSON nutrition payloads) are resolved,
 * cached, and enriched with allergens server-side. Falls back cleanly to direct Open Food Facts
 * and local Turkish catalog if offline or in mock mode.
 */
export async function fetchProductByBarcode(barcode: string): Promise<{
  detection: FoodItemDetection;
  imageUrl?: string;
  source: 'backend' | 'openfoodfacts' | 'fallback';
}> {
  const cleanBarcode = barcode.trim();

  // 0. Try live DietAI backend endpoint first when not in mock mode
  const cfg = apiService.getConfig();
  if (!cfg.isMock) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const baseUrl = resolveApiBaseUrl();
      const res = await fetch(`${baseUrl}/nutrition/scan-code`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ code: cleanBarcode }),
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.detection) {
          return {
            detection: {
              ...data.detection,
              id: `${data.detection.id}-${Date.now()}`,
            },
            imageUrl: data.imageUrl || undefined,
            source: 'backend',
          };
        }
      } else if (res.status === 404) {
        const errBody = await res.json().catch(() => null);
        throw new Error(
          errBody?.detail ||
            'Okutulan barkod/QR veritabanında bulunamadı. Lütfen tabağın fotoğrafını çekin veya manuel ekleyin.'
        );
      }
    } catch (err: any) {
      if (err?.message && err.message.includes('bulunamadı')) {
        throw err;
      }
      console.warn('[Barcode] Backend /nutrition/scan-code unreachable, falling back locally:', err);
    }
  }

  // 1. Check local mock dictionary if it matches
  if (MOCK_BARCODE_PRODUCTS[cleanBarcode]) {
    const mock = MOCK_BARCODE_PRODUCTS[cleanBarcode];
    return {
      detection: {
        id: `barcode-${cleanBarcode}-${Date.now()}`,
        foodName: mock.name,
        portionGrams: mock.servingGrams,
        confidenceScore: 0.99,
        nutrition: mock.nutrition,
      },
      imageUrl: mock.imageUrl,
      source: 'fallback',
    };
  }

  // 2. Fetch live data from Open Food Facts API v2
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanBarcode)}.json?fields=product_name,product_name_tr,brands,nutriments,serving_quantity,serving_size,image_front_url`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'DietAI-Mobile-Client/1.0 (bertan.beyal@example.com)',
      },
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      if (data && data.status === 1 && data.product) {
        const prod = data.product;
        const rawName = prod.product_name_tr || prod.product_name || 'Paketli Ürün';
        const brand = prod.brands ? `${prod.brands} ` : '';
        const foodName = `${brand}${rawName}`.trim();

        // Parse serving size
        let portionGrams = 100;
        if (prod.serving_quantity && !isNaN(Number(prod.serving_quantity))) {
          portionGrams = Math.round(Number(prod.serving_quantity));
        }

        const nutriments = prod.nutriments || {};

        // Calculate calories: prefer serving, then compute from 100g, or direct energy
        let calories = 150;
        if (nutriments['energy-kcal_serving'] != null) {
          calories = Math.round(nutriments['energy-kcal_serving']);
        } else if (nutriments['energy-kcal_100g'] != null) {
          calories = Math.round((nutriments['energy-kcal_100g'] * portionGrams) / 100);
        } else if (nutriments['energy-kcal'] != null) {
          calories = Math.round(nutriments['energy-kcal']);
        }

        // Calculate protein
        let proteinGrams = 8.0;
        if (nutriments['proteins_serving'] != null) {
          proteinGrams = Math.round(nutriments['proteins_serving'] * 10) / 10;
        } else if (nutriments['proteins_100g'] != null) {
          proteinGrams = Math.round(((nutriments['proteins_100g'] * portionGrams) / 100) * 10) / 10;
        }

        // Calculate carbs
        let carbsGrams = 15.0;
        if (nutriments['carbohydrates_serving'] != null) {
          carbsGrams = Math.round(nutriments['carbohydrates_serving'] * 10) / 10;
        } else if (nutriments['carbohydrates_100g'] != null) {
          carbsGrams = Math.round(((nutriments['carbohydrates_100g'] * portionGrams) / 100) * 10) / 10;
        }

        // Calculate fat
        let fatGrams = 5.0;
        if (nutriments['fat_serving'] != null) {
          fatGrams = Math.round(nutriments['fat_serving'] * 10) / 10;
        } else if (nutriments['fat_100g'] != null) {
          fatGrams = Math.round(((nutriments['fat_100g'] * portionGrams) / 100) * 10) / 10;
        }

        // Calculate fiber
        let fiberGrams: number | undefined = undefined;
        if (nutriments['fiber_serving'] != null) {
          fiberGrams = Math.round(nutriments['fiber_serving'] * 10) / 10;
        } else if (nutriments['fiber_100g'] != null) {
          fiberGrams = Math.round(((nutriments['fiber_100g'] * portionGrams) / 100) * 10) / 10;
        }

        return {
          detection: {
            id: `barcode-${cleanBarcode}-${Date.now()}`,
            foodName,
            portionGrams,
            confidenceScore: 0.99,
            nutrition: {
              calories,
              proteinGrams,
              carbsGrams,
              fatGrams,
              fiberGrams,
            },
          },
          imageUrl: prod.image_front_url || undefined,
          source: 'openfoodfacts',
        };
      } else {
        throw new Error('Okutulan barkoda ait ürün veritabanında bulunamadı. Lütfen tabağın fotoğrafını çekin veya yemeği arayarak ekleyin.');
      }
    } else {
      throw new Error('Barkod servisine ulaşılamadı (HTTP ' + response.status + '). Lütfen tekrar deneyin.');
    }
  } catch (err: any) {
    if (err?.message && (err.message.includes('bulunamadı') || err.message.includes('ulaşılamadı'))) {
      throw err;
    }
    console.warn(`[OpenFoodFacts] Barkod (${cleanBarcode}) API sorgusunda hata / zaman aşımı:`, err);
    throw new Error('Okutulan barkod veritabanında bulunamadı veya bağlantı zaman aşımına uğradı. Lütfen manuel ekleyin.');
  }
}
