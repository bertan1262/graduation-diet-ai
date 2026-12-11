import type { DietPlanSlot, LoggedMeal, MealSlotId } from '../../api/types';

export const SLOT_ORDER: MealSlotId[] = [
  'breakfast',
  'snack1',
  'lunch',
  'snack2',
  'dinner',
  'snack3',
];

export const SLOT_MEAL_TYPE: Record<MealSlotId, LoggedMeal['mealType']> = {
  breakfast: 'breakfast',
  snack1: 'snack',
  lunch: 'lunch',
  snack2: 'snack',
  dinner: 'dinner',
  snack3: 'snack',
};

export const SLOT_DEFAULT_META: Record<MealSlotId, { label: string; time: string }> = {
  breakfast: { label: 'Sabah Kahvaltısı', time: '08:00' },
  snack1: { label: 'Ara Öğün 1', time: '10:30' },
  lunch: { label: 'Öğle Yemeği', time: '13:00' },
  snack2: { label: 'Ara Öğün 2', time: '16:00' },
  dinner: { label: 'Akşam Yemeği', time: '19:00' },
  snack3: { label: 'Gece Ara Öğünü', time: '21:30' },
};

export const CALORIE_PRESETS = [1200, 1400, 1500, 1600, 1800, 2000, 2200] as const;

export const STYLE_CHIPS = [
  'Pratik',
  'Vejetaryen ağırlıklı',
  'Ekonomik',
  'Bol proteinli',
] as const;

export function getTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getClosestCaloriePreset(targetKcal: number): number {
  let closest: number = CALORIE_PRESETS[0];
  let bestDiff = Math.abs(targetKcal - closest);
  for (const preset of CALORIE_PRESETS) {
    const diff = Math.abs(targetKcal - preset);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = preset;
    }
  }
  return closest;
}

export function parseSlotMinutes(time: string): number {
  const [hStr, mStr] = time.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 12 * 60;
  return h * 60 + m;
}

/**
 * Picks the current or next upcoming undone slot based on local time.
 * Falls back to the first undone slot of the day. Returns null when all slots are completed.
 */
export function getCurrentOrNextSlot(
  slots: DietPlanSlot[],
  completions: Partial<Record<MealSlotId, string>>,
  now: Date = new Date()
): DietPlanSlot | null {
  const undone = slots.filter((slot) => !completions[slot.slot_id]);
  if (undone.length === 0) return null;

  const nowMins = now.getHours() * 60 + now.getMinutes();
  // Consider a slot "current or upcoming" if its time is within 90 minutes ago or in the future
  const upcoming = undone.find((slot) => parseSlotMinutes(slot.time) >= nowMins - 90);
  return upcoming ?? undone[0];
}

export function formatPortions(portions: number): string {
  return Number.isInteger(portions) ? String(portions) : portions.toFixed(1).replace(/\.0$/, '');
}

export function buildSlotMealName(slot: DietPlanSlot): string {
  const firstLine = slot.instructions[0]?.trim();
  if (!firstLine) return slot.label;
  const shortened = firstLine.length > 52 ? `${firstLine.slice(0, 49).trimEnd()}...` : firstLine;
  return `${slot.label} • ${shortened}`;
}
