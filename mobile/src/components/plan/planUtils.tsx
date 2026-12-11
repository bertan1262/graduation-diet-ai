import React from 'react';
import Svg, { Path, Polyline, Circle } from 'react-native-svg';
import {
  DietPlan,
  DietPlanSlotId,
  PlanIntensity,
  PlanProteinLevel,
} from '../../types';

export const CALORIE_PRESETS = [
  1200, 1400, 1500, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000,
] as const;

export const STYLE_NOTE_CHIPS = [
  'Pratik',
  'Vejetaryen ağırlıklı',
  'Ekonomik',
  'Akdeniz tarzı',
] as const;

export function getPlanIntensityLabel(intensity?: PlanIntensity): string {
  switch (intensity) {
    case 'light':
      return 'Hafif';
    case 'aggressive':
      return 'Yoğun';
    case 'moderate':
    default:
      return 'Dengeli';
  }
}

export function getPlanProteinLevelLabel(proteinLevel?: PlanProteinLevel): string {
  switch (proteinLevel) {
    case 'high':
      return 'Yüksek Protein';
    case 'extra_high':
      return 'Çok Yüksek (Sporcu)';
    case 'standard':
    default:
      return 'Standart Protein';
  }
}

export function getPlanProteinLevelShortLabel(proteinLevel?: PlanProteinLevel): string {
  switch (proteinLevel) {
    case 'high':
      return 'Yüksek Protein';
    case 'extra_high':
      return 'Sporcu Protein';
    case 'standard':
    default:
      return 'Standart Protein';
  }
}

export function formatPlanProfileBadge(
  intensity?: PlanIntensity,
  proteinLevel?: PlanProteinLevel
): string | null {
  if (!intensity && !proteinLevel) return null;
  const parts: string[] = [];
  if (intensity) {
    parts.push(getPlanIntensityLabel(intensity));
  }
  if (proteinLevel) {
    parts.push(getPlanProteinLevelShortLabel(proteinLevel));
  }
  return parts.join(' • ');
}

export function getClosestCaloriePreset(targetKcal: number): number {
  const safeTarget = Number.isFinite(targetKcal) && targetKcal > 0 ? targetKcal : 2000;
  let closest: number = CALORIE_PRESETS[0];
  let minDiff = Math.abs(safeTarget - closest);

  for (const preset of CALORIE_PRESETS) {
    const diff = Math.abs(safeTarget - preset);
    if (diff < minDiff) {
      minDiff = diff;
      closest = preset;
    }
  }
  return closest;
}

export function parseSlotTimeMinutes(timeStr: string): number {
  const parts = timeStr.split(':').map((v) => parseInt(v, 10));
  if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  return 12 * 60;
}

export function getHighlightedSlotId(
  plan: DietPlan | null,
  todayCompletions: Partial<Record<DietPlanSlotId, string>>,
  now: Date
): DietPlanSlotId | null {
  if (!plan || !plan.slots || plan.slots.length === 0) return null;

  const undoneSlots = plan.slots.filter((slot) => !todayCompletions[slot.slotId]);
  if (undoneSlots.length === 0) return null;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // Prefer the first unfinished slot that is either currently active (within last 90 min) or upcoming
  const currentOrUpcoming = undoneSlots.find(
    (slot) => parseSlotTimeMinutes(slot.time) >= currentMinutes - 90
  );

  return (currentOrUpcoming ?? undoneSlots[0]).slotId;
}

export function getSlotTimingBadge(slotTime: string, now: Date): string {
  const slotMinutes = parseSlotTimeMinutes(slotTime);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const diff = slotMinutes - currentMinutes;

  if (Math.abs(diff) <= 90) return 'Şimdiki Öğün';
  if (diff > 90) return 'Sıradaki Öğün';
  return 'Bekleyen Öğün';
}

export function formatExchangePortions(portions: number): string {
  if (!Number.isFinite(portions)) return '1';
  const rounded = Math.round(portions * 10) / 10;
  if (rounded === 0.5) return '½';
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace('.', ',');
}

interface MiniIconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const RefreshIcon: React.FC<MiniIconProps> = ({
  size = 15,
  color = '#0F172A',
  strokeWidth = 2,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Polyline
      points="3 3 3 8 8 8"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Polyline
      points="16 16 21 16 21 21"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ClockIcon: React.FC<MiniIconProps> = ({
  size = 14,
  color = '#64748B',
  strokeWidth = 2,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle
      cx={12}
      cy={12}
      r={9}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Polyline
      points="12 7 12 12 15.5 14"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronIcon: React.FC<MiniIconProps & { direction?: 'up' | 'down' | 'right' }> = ({
  size = 16,
  color = '#64748B',
  strokeWidth = 2,
  direction = 'down',
}) => {
  const points =
    direction === 'up'
      ? '18 15 12 9 6 15'
      : direction === 'right'
      ? '9 18 15 12 9 6'
      : '6 9 12 15 18 9';

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points={points}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};
