import {
  DietPlan,
  DietPlanExchange,
  DietPlanSlot,
  DietPlanSlotId,
  MealType,
} from '../types';

export interface DietPlanSlotMeta {
  slotId: DietPlanSlotId;
  label: string;
  time: string;
  mealType: MealType;
}

export const DIET_PLAN_SLOTS_META: readonly DietPlanSlotMeta[] = [
  { slotId: 'breakfast', label: 'Sabah Kahvaltısı', time: '08:00', mealType: 'breakfast' },
  { slotId: 'snack1', label: 'Ara Öğün 1', time: '10:30', mealType: 'snack' },
  { slotId: 'lunch', label: 'Öğle Yemeği', time: '13:00', mealType: 'lunch' },
  { slotId: 'snack2', label: 'Ara Öğün 2', time: '16:00', mealType: 'snack' },
  { slotId: 'dinner', label: 'Akşam Yemeği', time: '19:00', mealType: 'dinner' },
  { slotId: 'snack3', label: 'Gece Ara Öğünü', time: '21:30', mealType: 'snack' },
] as const;

export const SLOT_TO_MEAL_TYPE: Record<DietPlanSlotId, MealType> = {
  breakfast: 'breakfast',
  snack1: 'snack',
  lunch: 'lunch',
  snack2: 'snack',
  dinner: 'dinner',
  snack3: 'snack',
};

export interface ExchangeFoodDefinition {
  id: string;
  label: string;
  category: 'sut' | 'ekmek' | 'et' | 'sebze' | 'yag';
  carb: number;
  protein: number;
  fat: number;
  kcal: number;
}

export const DEFAULT_EXCHANGE_FOODS: readonly ExchangeFoodDefinition[] = [
  { id: 'milk', label: 'Süt', category: 'sut', carb: 9, protein: 6, fat: 6, kcal: 114 },
  { id: 'milk_yy', label: 'Süt (YY)', category: 'sut', carb: 9, protein: 6, fat: 3, kcal: 87 },
  { id: 'bread', label: 'Ekmek', category: 'ekmek', carb: 15, protein: 2, fat: 0, kcal: 68 },
  { id: 'meat', label: 'Et', category: 'et', carb: 0, protein: 6, fat: 5, kcal: 69 },
  { id: 'egg_cheese', label: 'Yumurta/Peynir', category: 'et', carb: 0, protein: 6, fat: 5, kcal: 69 },
  { id: 'vegetable', label: 'Sebze', category: 'sebze', carb: 6, protein: 1, fat: 0, kcal: 28 },
  { id: 'fruit', label: 'Meyve', category: 'sebze', carb: 15, protein: 0, fat: 0, kcal: 60 },
  { id: 'fat', label: 'Yağ', category: 'yag', carb: 0, protein: 0, fat: 5, kcal: 45 },
  { id: 'oil_seed', label: 'Yağlı Tohum', category: 'yag', carb: 0, protein: 2, fat: 5, kcal: 53 },
] as const;

export interface CaloriePreset {
  kcal: number;
  label: string;
  exchangeCounts: Record<string, number>;
}

export const CALORIE_PRESETS: readonly CaloriePreset[] = [
  {
    kcal: 1200,
    label: '1200 kcal',
    exchangeCounts: {
      milk_yy: 2.0,
      bread: 4.0,
      meat: 2.0,
      egg_cheese: 2.0,
      vegetable: 2.0,
      fruit: 3.0,
      fat: 3.0,
    },
  },
  {
    kcal: 1400,
    label: '1400 kcal',
    exchangeCounts: {
      milk_yy: 2.0,
      bread: 5.0,
      meat: 3.0,
      egg_cheese: 2.0,
      vegetable: 2.5,
      fruit: 3.0,
      fat: 3.5,
      oil_seed: 0.5,
    },
  },
  {
    kcal: 1500,
    label: '1500 kcal',
    exchangeCounts: {
      milk_yy: 2.0,
      bread: 6.0,
      meat: 3.0,
      egg_cheese: 2.0,
      vegetable: 3.0,
      fruit: 3.0,
      fat: 4.0,
      oil_seed: 0.5,
    },
  },
  {
    kcal: 1600,
    label: '1600 kcal',
    exchangeCounts: {
      milk_yy: 2.0,
      bread: 6.5,
      meat: 3.5,
      egg_cheese: 2.0,
      vegetable: 3.0,
      fruit: 3.5,
      fat: 4.0,
      oil_seed: 0.5,
    },
  },
  {
    kcal: 1800,
    label: '1800 kcal',
    exchangeCounts: {
      milk_yy: 2.0,
      bread: 8.0,
      meat: 4.0,
      egg_cheese: 2.0,
      vegetable: 3.0,
      fruit: 4.0,
      fat: 4.0,
      oil_seed: 1.0,
    },
  },
  {
    kcal: 2000,
    label: '2000 kcal',
    exchangeCounts: {
      milk_yy: 3.0,
      bread: 9.0,
      meat: 4.0,
      egg_cheese: 2.0,
      vegetable: 3.0,
      fruit: 4.0,
      fat: 5.0,
      oil_seed: 1.0,
    },
  },
  {
    kcal: 2200,
    label: '2200 kcal',
    exchangeCounts: {
      milk_yy: 3.0,
      bread: 10.0,
      meat: 5.0,
      egg_cheese: 2.0,
      vegetable: 4.0,
      fruit: 4.5,
      fat: 5.0,
      oil_seed: 1.0,
    },
  },
] as const;

export function getClosestPreset(targetKcal: number): CaloriePreset {
  const safeTarget = Number.isFinite(targetKcal) && targetKcal > 0 ? targetKcal : 2000;
  let closest = CALORIE_PRESETS[0];
  let bestDiff = Math.abs(closest.kcal - safeTarget);
  for (const preset of CALORIE_PRESETS) {
    const diff = Math.abs(preset.kcal - safeTarget);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = preset;
    }
  }
  return closest;
}

export function formatPortion(value: number): string {
  if (Math.abs(value - Math.round(value)) < 1e-6) {
    return `${Math.round(value)}`;
  }
  return value.toFixed(1).replace('.', ',');
}

function getDistributionWeights(
  food: ExchangeFoodDefinition,
  total: number
): [DietPlanSlotId, number][] {
  switch (food.id) {
    case 'egg_cheese':
      return [['breakfast', 1.0]];
    case 'milk':
    case 'milk_yy':
      return total >= 2.5
        ? [
            ['breakfast', 0.34],
            ['snack2', 0.33],
            ['snack3', 0.33],
          ]
        : [
            ['breakfast', 0.5],
            ['snack3', 0.5],
          ];
    case 'meat':
    case 'vegetable':
      return [
        ['lunch', 0.5],
        ['dinner', 0.5],
      ];
    case 'bread':
      return [
        ['breakfast', 0.35],
        ['lunch', 0.35],
        ['dinner', 0.3],
      ];
    case 'fruit':
      return total >= 2.5
        ? [
            ['snack1', 0.34],
            ['snack2', 0.33],
            ['snack3', 0.33],
          ]
        : [
            ['snack1', 0.5],
            ['snack2', 0.5],
          ];
    case 'oil_seed':
      return [
        ['snack1', 0.5],
        ['snack2', 0.5],
      ];
    case 'fat':
      return [
        ['breakfast', 0.2],
        ['lunch', 0.4],
        ['dinner', 0.4],
      ];
    default:
      return [
        ['snack1', 0.5],
        ['snack2', 0.5],
      ];
  }
}

/**
 * Pure TS port of backend/app/services/exchanges.py auto_distribute_exchanges.
 * Distributes 100% of exchange counts across the 6 daily slots in 0.5-portion steps
 * using Largest Remainder allocation.
 */
export function autoDistributeExchanges(
  exchangeCounts: Record<string, number>
): Record<DietPlanSlotId, Record<string, number>> {
  const matrix: Record<DietPlanSlotId, Record<string, number>> = {
    breakfast: {},
    snack1: {},
    lunch: {},
    snack2: {},
    dinner: {},
    snack3: {},
  };

  for (const food of DEFAULT_EXCHANGE_FOODS) {
    const total = Number(exchangeCounts[food.id] ?? 0);
    if (!Number.isFinite(total) || total <= 0.0001) {
      continue;
    }

    const weights = getDistributionWeights(food, total);
    const totalHalfUnits = Math.floor(total * 2.0 + 1e-9);
    const remainderFraction = Math.round((total - totalHalfUnits * 0.5) * 100) / 100;

    if (totalHalfUnits > 0) {
      const allocated = weights.map(([slot, weight]) => {
        const exact = totalHalfUnits * weight;
        const units = Math.floor(exact);
        return {
          slot,
          units,
          frac: exact - units,
          weight,
        };
      });

      const used = allocated.reduce((acc, item) => acc + item.units, 0);
      let left = totalHalfUnits - used;

      if (left > 0) {
        const ranked = allocated
          .map((_, idx) => idx)
          .sort((a, b) => {
            const fracDiff =
              Math.round(allocated[b].frac * 1e9) - Math.round(allocated[a].frac * 1e9);
            if (fracDiff !== 0) return fracDiff;
            return allocated[b].weight - allocated[a].weight;
          });

        for (const idx of ranked) {
          if (left <= 0) break;
          allocated[idx].units += 1;
          left -= 1;
        }
      }

      for (const item of allocated) {
        if (item.units > 0) {
          matrix[item.slot][food.id] = Math.round(item.units * 0.5 * 100) / 100;
        }
      }
    }

    if (remainderFraction > 0.0001) {
      const primarySlot = weights[0][0];
      const current = matrix[primarySlot][food.id] ?? 0;
      matrix[primarySlot][food.id] = Math.round((current + remainderFraction) * 100) / 100;
    }
  }

  return matrix;
}

export interface ClinicalRiskFlags {
  diabetes?: boolean;
  cholesterol?: boolean;
  hypertension?: boolean;
  b12?: boolean;
  iron?: boolean;
  magnesium?: boolean;
}

function renderExchangeSentence(
  foodId: string,
  portions: number,
  slotId: DietPlanSlotId,
  variantIndex: number,
  styleNote?: string | null,
  risks?: ClinicalRiskFlags
): string {
  const p = formatPortion(portions);
  const style = (styleNote || '').toLocaleLowerCase('tr-TR');
  const isVegetarian = style.includes('vejetaryen') || style.includes('etsiz');
  const isPractical = style.includes('pratik') || style.includes('hızlı') || style.includes('kolay');
  const isLowSalt = Boolean(risks?.hypertension);
  const isDiabetes = Boolean(risks?.diabetes);
  const isCholesterol = Boolean(risks?.cholesterol);

  const v = ((variantIndex % 4) + 4) % 4;

  switch (foodId) {
    case 'milk_yy': {
      const ml = Math.round(portions * 200);
      const variants = [
        `${p} su bardağı yarım yağlı süt, yoğurt veya kefir (${ml} ml)`,
        `${p} kase (${ml} g) yarım yağlı ev yoğurdu veya sade kefir`,
        `${p} su bardağı (${ml} ml) yarım yağlı süt veya ${formatPortion(portions * 2)} bardak ayran`,
        `${p} su bardağı (${ml} ml) sade probiyotik kefir veya laktozsuz yarım yağlı süt`,
      ];
      return variants[v];
    }
    case 'milk': {
      const ml = Math.round(portions * 200);
      const variants = [
        `${p} su bardağı tam yağlı süt veya yoğurt (${ml} ml)`,
        `${p} kase (${ml} g) ev yapımı yoğurt veya kefir`,
        `${p} su bardağı (${ml} ml) süt veya ${formatPortion(portions * 2)} su bardağı ayran`,
        `${p} kase (${ml} g) süzme yoğurt veya sade kefir`,
      ];
      return variants[v];
    }
    case 'bread': {
      const grams = Math.round(portions * 25);
      const tbspBulgur = Math.round(portions * 3);
      const soupBowls = formatPortion(portions);
      if (slotId === 'breakfast') {
        const variants = [
          `${p} ince dilim tam buğday ekmeği (${grams} g)`,
          `${p} ince dilim ekşi mayalı çavdar ekmeği (${grams} g)`,
          `${tbspBulgur} yemek kaşığı yulaf ezmesi (${grams} g) veya ${p} dilim tam buğday ekmeği`,
          `${p} ince dilim kızarmış tam tahıllı ekmek (${grams} g)`,
        ];
        return variants[v];
      }
      if (isPractical) {
        const practicalVariants = [
          `${p} ince dilim tam buğday ekmeği (${grams} g)`,
          `${soupBowls} küçük kase mercimek çorbası`,
          `${tbspBulgur} yemek kaşığı haşlanmış kinoa veya bulgur pilavı`,
          `${p} ince dilim ekşi mayalı tam tahıllı ekmek (${grams} g)`,
        ];
        return practicalVariants[v];
      }
      const variants = [
        `${p} ince dilim tam buğday ekmeği (${grams} g)`,
        `${tbspBulgur} yemek kaşığı bulgur pilavı veya ${p} dilim tam buğday ekmeği`,
        `${soupBowls} küçük kase unsuz sebze/mercimek çorbası`,
        `${tbspBulgur} yemek kaşığı tam buğday makarna veya karabuğday (${grams} g çiğ eşdeğeri)`,
      ];
      return variants[v];
    }
    case 'meat': {
      const grams = Math.round(portions * 30);
      if (isVegetarian) {
        const vegVariants = [
          `${Math.round(portions * 4)} yemek kaşığı haşlanmış yeşil mercimek veya nohut (${grams} g et eşdeğeri)`,
          `${grams} g fırınlanmış tofu veya lor peynirli sebzeli omlet`,
          `${Math.round(portions * 4)} yemek kaşığı barbunya/kuru fasulye piyazı`,
          `${grams} g az yağlı süzme peynirli ve kinoa destekli protein kasesi`,
        ];
        return vegVariants[v];
      }
      if (isCholesterol) {
        const cholVariants = [
          `${p} köfte büyüklüğünde (${grams} g) ızgara derisiz tavuk göğsü veya fırın balık`,
          `${p} köfte büyüklüğünde (${grams} g) buğulama somon/levrek veya hindi göğsü`,
          `${p} köfte büyüklüğünde (${grams} g) haşlama tavuk veya ızgara hamsi`,
          `${p} köfte büyüklüğünde (${grams} g) fırın hindi şinitzel (yağsız) veya somon`,
        ];
        return cholVariants[v];
      }
      const variants = [
        `${p} köfte büyüklüğünde (${grams} g) ızgara tavuk, et veya balık`,
        `${p} köfte büyüklüğünde (${grams} g) fırın somon veya ızgara levrek`,
        `${p} köfte büyüklüğünde (${grams} g) ızgara hindi göğsü veya ev yapımı yağsız köfte`,
        `${p} köfte büyüklüğünde (${grams} g) sote tavuk göğsü veya haşlama yağsız dana eti`,
      ];
      return variants[v];
    }
    case 'egg_cheese': {
      const grams = Math.round(portions * 30);
      const cheeseAdj = isLowSalt ? 'az tuzlu ve az yağlı' : 'az yağlı';
      if (portions === 2) {
        const pairVariants = [
          `1 haşlanmış yumurta ve 1 dilim (30 g) ${cheeseAdj} beyaz peynir`,
          `2 yumurtalı yağsız dereotlu/maydanozlu omlet`,
          `1 haşlanmış yumurta ve 2 yemek kaşığı (45 g) ${cheeseAdj} lor peyniri`,
          `1 yumurtalı sebzeli menemen ve 1 dilim (30 g) ${cheeseAdj} dil peyniri`,
        ];
        return pairVariants[v];
      }
      const variants = [
        `${p} haşlanmış yumurta veya ${p} dilim (${grams} g) ${cheeseAdj} beyaz peynir`,
        `${p} adet yumurta ile sebzeli omlet veya ${grams} g ${cheeseAdj} lor peyniri`,
        `${p} adet rafadan yumurta veya ${p} dilim (${grams} g) ${cheeseAdj} taze kaşar/dil peyniri`,
        `${p} haşlanmış yumurta veya ${grams} g ${cheeseAdj} çökelek/peynir`,
      ];
      return variants[v];
    }
    case 'vegetable': {
      const tbsp = Math.round(portions * 6);
      const variants = [
        `${tbsp} yemek kaşığı zeytinyağlı sebze yemeği veya ${p} kase söğüş salata`,
        `${tbsp} yemek kaşığı fırınlanmış mevsim sebzesi (kabak, brokoli, biber) ve bol yeşillik`,
        `${p} büyük kase limonlu Akdeniz yeşillikli mevsim salatası`,
        `${tbsp} yemek kaşığı az yağlı taze fasulye/ıspanak yemeği veya közlenmiş sebze`,
      ];
      return variants[v];
    }
    case 'fruit': {
      if (isDiabetes) {
        const diabVariants = [
          `${p} orta boy düşük glisemik indeksli meyve (yeşil elma, armut veya portakal)`,
          `${p} porsiyon tarçınlı yeşil elma veya 1 küçük boy kivi`,
          `${p} orta boy armut veya ${Math.round(portions * 10)} adet taze çilek`,
          `${p} orta boy portakal veya greyfurt (posasıyla birlikte)`,
        ];
        return diabVariants[v];
      }
      const variants = [
        `${p} orta boy mevsim meyvesi`,
        `${p} orta boy elma, armut veya portakal`,
        `${p} porsiyon mevsim meyvesi (ör. ${Math.round(portions * 10)} çilek veya ${p} küçük muz)`,
        `${p} orta boy kivi, şeftali veya tarçınlı yeşil elma`,
      ];
      return variants[v];
    }
    case 'fat': {
      const olives = Math.round(portions * 5);
      const avocadoLabel =
        portions <= 1
          ? '1/4 avokado'
          : portions <= 2
          ? 'yarım avokado'
          : `${formatPortion(Math.round(portions * 0.25 * 2) / 2)} avokado`;
      if (isLowSalt) {
        const saltFreeVariants = [
          `${p} tatlı kaşığı soğuk sıkım zeytinyağı veya ${avocadoLabel}`,
          `${p} tatlı kaşığı sızma zeytinyağı (salata/yemek üzerine)`,
          `${formatPortion(portions * 2)} tam tuzsuz ceviz veya ${p} tatlı kaşığı zeytinyağı`,
          `${avocadoLabel} dilimi`,
        ];
        return saltFreeVariants[v];
      }
      const variants = [
        `${p} tatlı kaşığı zeytinyağı veya ${olives} adet zeytin`,
        `${p} tatlı kaşığı sızma zeytinyağı veya ${avocadoLabel}`,
        `${olives} adet az tuzlu zeytin veya ${p} tatlı kaşığı zeytinyağı`,
        `${p} tatlı kaşığı soğuk sıkım zeytinyağı (salata sosu olarak)`,
      ];
      return variants[v];
    }
    case 'oil_seed': {
      if (Math.abs(portions - 0.5) < 0.05) {
        const halfVariants = [
          '1 tam ceviz veya 3-4 çiğ badem',
          '4 adet çiğ fındık veya 1 tam ceviz',
          '1 tatlı kaşığı çiğ kabak çekirdeği veya 3-4 çiğ badem',
          '3-4 adet çiğ badem veya 1 tam ceviz içi',
        ];
        return halfVariants[v];
      }
      const walnuts = Math.max(1, Math.round(portions * 2));
      const almonds = Math.max(3, Math.round(portions * 7));
      const variants = [
        `${walnuts} tam ceviz veya ${almonds} adet çiğ badem`,
        `${almonds} adet çiğ fındık veya ${walnuts} tam ceviz`,
        `${walnuts} tam ceviz veya ${Math.max(1, Math.round(portions * 2))} tatlı kaşığı çiğ kabak çekirdeği`,
        `${almonds} adet çiğ badem/fındık karışımı`,
      ];
      return variants[v];
    }
    default:
      return `${p} porsiyon ${foodId}`;
  }
}

function buildClinicalTips(risks?: ClinicalRiskFlags, styleNote?: string | null): string[] {
  const tips: string[] = [];
  if (risks?.diabetes) {
    tips.push('Kan şekeri dengesi için öğün saatlerine sadık kalın ve basit şekerden uzak durun.');
  }
  if (risks?.hypertension) {
    tips.push('Günlük tuz tüketimini 5 g altında tutun; az tuzlu peynir ve taze baharatları tercih edin.');
  }
  if (risks?.cholesterol) {
    tips.push('Doymuş yağ yerine soğuk sıkım zeytinyağı, balık ve lifli sebzelere öncelik verin.');
  }
  if (risks?.iron) {
    tips.push('Demir emilimi için et/yumurta öğünlerine limonlu yeşillik ekleyin; yemekle çay/kahve içmeyin.');
  }
  if (risks?.b12) {
    tips.push('B12 desteği için planınızdaki et, yumurta, süt ve kefir porsiyonlarını atlamayın.');
  }
  if (risks?.magnesium) {
    tips.push('Magnezyum için koyu yeşil yapraklı sebzeleri ve çiğ kuruyemişleri düzenli tüketin.');
  }
  if (styleNote && styleNote.trim().length > 0 && tips.length < 3) {
    tips.push(`Tercihiniz ("${styleNote.trim()}") doğrultusunda eşdeğer porsiyonları koruyarak çeşitlilik sağlayabilirsiniz.`);
  }

  const defaults = [
    'Her öğünden önce 1 bardak su içerek günlük hidrasyon ve tokluk dengenizi destekleyin.',
    'Öğünler arasında 2,5–3 saat bırakarak metabolizmanızı dengede tutun.',
    'Ana öğünlerde tabağınızı önce salata ve proteinle başlatmak kan şekeri dalgalanmasını azaltır.',
  ];

  for (const fallbackTip of defaults) {
    if (tips.length >= 3) break;
    tips.push(fallbackTip);
  }

  return tips.slice(0, 3);
}

export interface OfflinePlanOptions {
  targetKcal?: number;
  styleNote?: string;
  gender?: 'male' | 'female';
  age?: number;
  clinicalRisks?: ClinicalRiskFlags;
}

export function generateDietPlanOffline(opts?: OfflinePlanOptions): DietPlan {
  const requestedKcal = opts?.targetKcal && opts.targetKcal > 0 ? opts.targetKcal : 2000;
  const preset = getClosestPreset(requestedKcal);
  const matrix = autoDistributeExchanges(preset.exchangeCounts);
  const foodMap = new Map(DEFAULT_EXCHANGE_FOODS.map((f) => [f.id, f]));

  const slots: DietPlanSlot[] = DIET_PLAN_SLOTS_META.map((meta) => {
    const slotExchangesMap = matrix[meta.slotId] || {};
    const exchanges: DietPlanExchange[] = [];
    let kcal = 0;
    let proteinG = 0;
    let carbsG = 0;
    let fatG = 0;

    for (const food of DEFAULT_EXCHANGE_FOODS) {
      const portions = slotExchangesMap[food.id];
      if (!portions || portions <= 0.0001) continue;
      exchanges.push({
        foodId: food.id,
        label: food.label,
        portions,
      });
      const def = foodMap.get(food.id);
      if (def) {
        kcal += def.kcal * portions;
        proteinG += def.protein * portions;
        carbsG += def.carb * portions;
        fatG += def.fat * portions;
      }
    }

    const instructions = exchanges.map((ex) =>
      renderExchangeSentence(ex.foodId, ex.portions, meta.slotId, 0, opts?.styleNote, opts?.clinicalRisks)
    );

    return {
      slotId: meta.slotId,
      label: meta.label,
      time: meta.time,
      targetKcal: Math.round(kcal),
      proteinG: Math.round(proteinG * 10) / 10,
      carbsG: Math.round(carbsG * 10) / 10,
      fatG: Math.round(fatG * 10) / 10,
      exchanges,
      instructions:
        instructions.length > 0
          ? instructions
          : ['1 fincan şekersiz bitki çayı ve 1 bardak su'],
    };
  });

  const totalPlanKcal = slots.reduce((sum, s) => sum + s.targetKcal, 0);
  const cleanNote = opts?.styleNote?.trim() || null;

  return {
    id: `plan-local-${Date.now()}`,
    createdAt: new Date().toISOString(),
    title: cleanNote
      ? `${preset.kcal} kcal ${cleanNote} Günlük Plan`
      : `${preset.kcal} kcal Dengeli Klinik Diyet Planı`,
    targetKcal: Math.round(totalPlanKcal),
    presetKcal: preset.kcal,
    summary: `Türkiye Besin Değişim Listesi ile dengelenmiş, ${preset.kcal} kcal hedef kalorili 6 öğünlük günlük beslenme planınız hazır.`,
    tips: buildClinicalTips(opts?.clinicalRisks, cleanNote),
    styleNote: cleanNote,
    slots,
    aiAvailable: false,
    model: 'offline-exchange-engine',
  };
}

/**
 * Generates an alternate set of Turkish natural-language instructions for a single slot
 * while preserving its exact exchanges and macro targets.
 */
export function regenerateSlotOffline(
  slot: DietPlanSlot,
  styleNote?: string,
  clinicalRisks?: ClinicalRiskFlags
): DietPlanSlot {
  if (!slot.exchanges || slot.exchanges.length === 0) {
    return {
      ...slot,
      instructions: ['1 fincan şekersiz yeşil çay veya ıhlamur ve 1 bardak su'],
    };
  }

  // Pick the next variant index that produces visibly different instructions
  const prevJoined = slot.instructions.join(' | ');
  let chosenInstructions: string[] = [];

  for (let variant = 1; variant <= 4; variant += 1) {
    const candidate = slot.exchanges.map((ex, idx) =>
      renderExchangeSentence(
        ex.foodId,
        ex.portions,
        slot.slotId,
        variant + idx,
        styleNote,
        clinicalRisks
      )
    );
    if (candidate.join(' | ') !== prevJoined) {
      chosenInstructions = candidate;
      break;
    }
  }

  if (chosenInstructions.length === 0) {
    const randomOffset = Math.floor(Math.random() * 3) + 1;
    chosenInstructions = slot.exchanges.map((ex, idx) =>
      renderExchangeSentence(
        ex.foodId,
        ex.portions,
        slot.slotId,
        randomOffset + idx,
        styleNote,
        clinicalRisks
      )
    );
  }

  return {
    ...slot,
    instructions: chosenInstructions,
  };
}
