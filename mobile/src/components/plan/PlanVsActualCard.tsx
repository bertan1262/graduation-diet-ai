import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { DietPlan, DietPlanSlotId, LoggedMealItem, MealType } from '../../types';
import { AppIcon } from '../common/AppIcon';
import { ChevronIcon } from './planUtils';

export interface PlanVsActualCardProps {
  plan: DietPlan;
  todayMeals: LoggedMealItem[];
  todayCompletions: Partial<Record<DietPlanSlotId, string>>;
  isDarkMode: boolean;
  defaultExpanded?: boolean;
  onAskDietitian?: (prompt: string) => void;
}

interface CategoryRow {
  mealType: MealType;
  label: string;
  plannedKcal: number;
  actualKcal: number;
}

function mapSlotToMealType(slotId: DietPlanSlotId): MealType {
  if (slotId === 'breakfast') return 'breakfast';
  if (slotId === 'lunch') return 'lunch';
  if (slotId === 'dinner') return 'dinner';
  return 'snack';
}

export const PlanVsActualCard: React.FC<PlanVsActualCardProps> = ({
  plan,
  todayMeals,
  todayCompletions,
  isDarkMode,
  defaultExpanded = false,
  onAskDietitian,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const toggleExpanded = () => {
    Haptics.selectionAsync().catch(() => {});
    setIsExpanded((prev) => !prev);
  };

  const {
    rows,
    totalPlanned,
    totalActual,
    completedSlots,
    adherencePercent,
    overCategories,
  } = useMemo(() => {
    const plannedByType: Record<MealType, number> = {
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      snack: 0,
    };
    for (const slot of plan.slots) {
      const mType = mapSlotToMealType(slot.slotId);
      plannedByType[mType] += slot.targetKcal;
    }

    const actualByType: Record<MealType, number> = {
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      snack: 0,
    };
    for (const meal of todayMeals) {
      actualByType[meal.mealType] = (actualByType[meal.mealType] ?? 0) + meal.calories;
    }

    const builtRows: CategoryRow[] = [
      {
        mealType: 'breakfast',
        label: 'Kahvaltı',
        plannedKcal: Math.round(plannedByType.breakfast),
        actualKcal: Math.round(actualByType.breakfast),
      },
      {
        mealType: 'lunch',
        label: 'Öğle',
        plannedKcal: Math.round(plannedByType.lunch),
        actualKcal: Math.round(actualByType.lunch),
      },
      {
        mealType: 'dinner',
        label: 'Akşam',
        plannedKcal: Math.round(plannedByType.dinner),
        actualKcal: Math.round(actualByType.dinner),
      },
      {
        mealType: 'snack',
        label: 'Ara Öğünler',
        plannedKcal: Math.round(plannedByType.snack),
        actualKcal: Math.round(actualByType.snack),
      },
    ];

    const sumPlanned =
      builtRows.reduce((acc, r) => acc + r.plannedKcal, 0) || Math.round(plan.targetKcal);
    const sumActual = builtRows.reduce((acc, r) => acc + r.actualKcal, 0);
    const doneCount = plan.slots.filter((s) => Boolean(todayCompletions[s.slotId])).length;

    // Weighted adherence %: combines per-category calorie accuracy (70%) + completed plan slots (30%)
    // so logging 1800 kcal in Dinner alone cannot masquerade as 90% adherence.
    let weightedAccuracySum = 0;
    let totalWeight = 0;
    const exceeded: CategoryRow[] = [];

    for (const row of builtRows) {
      if (row.plannedKcal <= 0) continue;
      totalWeight += row.plannedKcal;
      if (row.actualKcal > row.plannedKcal * 1.2) {
        exceeded.push(row);
      }
      const ratio = row.actualKcal / row.plannedKcal;
      const accuracy =
        row.actualKcal === 0
          ? 0
          : ratio <= 1
          ? ratio
          : Math.max(0, 1 - (ratio - 1) * 1.25);
      weightedAccuracySum += accuracy * row.plannedKcal;
    }

    const categoryScore = totalWeight > 0 ? (weightedAccuracySum / totalWeight) * 100 : 0;
    const slotScore =
      plan.slots.length > 0 ? (doneCount / plan.slots.length) * 100 : categoryScore;

    const adherence =
      sumActual === 0 && doneCount === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(categoryScore * 0.7 + slotScore * 0.3)));

    return {
      rows: builtRows,
      totalPlanned: sumPlanned,
      totalActual: sumActual,
      completedSlots: doneCount,
      adherencePercent: adherence,
      overCategories: exceeded,
    };
  }, [plan, todayMeals, todayCompletions]);

  const isOverTotal = totalPlanned > 0 && totalActual > totalPlanned * 1.1;
  const shouldShowBalanceCta =
    Boolean(onAskDietitian) && (adherencePercent < 75 || overCategories.length > 0);

  const handleBalancePress = () => {
    if (!onAskDietitian) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const overSummary =
      overCategories.length > 0
        ? ` Özellikle ${overCategories
            .map((c) => `${c.label} (${c.actualKcal}/${c.plannedKcal} kcal)`)
            .join(', ')} hedefi aştı.`
        : '';
    const prompt = `Bugünkü plan uyumum %${adherencePercent} (${totalActual}/${totalPlanned} kcal, ${completedSlots}/${plan.slots.length} öğün tamamlandı).${overSummary} Günün geri kalanını dengeli tamamlamak için nasıl bir ayarlama önerirsin?`;
    onAskDietitian(prompt);
  };
  const overallBarColor = isOverTotal
    ? Colors.danger
    : adherencePercent >= 75
    ? theme.primary
    : Colors.calories;

  return (
    <View style={styles.card}>
      {/* Collapsible Header */}
      <TouchableOpacity
        style={styles.headerRow}
        onPress={toggleExpanded}
        activeOpacity={0.78}
      >
        <View style={styles.headerLeft}>
          <View style={styles.eyebrowRow}>
            <AppIcon name="scale" size={13} color={theme.info} />
            <Text style={styles.eyebrowText}>PLAN VS GERÇEKLEŞEN</Text>
          </View>
          <Text style={styles.title}>Günlük Plan Uyumu</Text>
          <Text style={styles.subtitle}>
            {totalActual} / {totalPlanned} kcal • {completedSlots}/{plan.slots.length} öğün
          </Text>
        </View>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.adherencePill,
              {
                backgroundColor: isOverTotal
                  ? isDarkMode
                    ? 'rgba(239, 68, 68, 0.2)'
                    : '#FEE2E2'
                  : isDarkMode
                  ? theme.primaryMuted
                  : Colors.primaryLight,
              },
            ]}
          >
            <Text
              style={[
                styles.adherencePillText,
                {
                  color: isOverTotal
                    ? Colors.danger
                    : isDarkMode
                    ? theme.primary
                    : Colors.primaryDark,
                },
              ]}
            >
              %{adherencePercent} Uyum
            </Text>
          </View>

          <View style={styles.togglePill}>
            <Text style={styles.toggleText}>{isExpanded ? 'Gizle' : 'Göster'}</Text>
            <ChevronIcon
              size={15}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
              direction={isExpanded ? 'up' : 'down'}
            />
          </View>
        </View>
      </TouchableOpacity>

      {/* Overall Adherence Bar (always visible) */}
      <View
        style={[
          styles.overallBarTrack,
          !isExpanded && styles.overallBarTrackCollapsed,
        ]}
      >
        <View
          style={[
            styles.overallBarFill,
            {
              width: `${Math.min(100, adherencePercent)}%`,
              backgroundColor: overallBarColor,
            },
          ]}
        />
      </View>

      {isExpanded && (
        <>
          {/* Legend */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: theme.borderDark }]} />
              <Text style={styles.legendText}>Planlanan (kcal)</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
              <Text style={styles.legendText}>Gerçekleşen (kcal)</Text>
            </View>
          </View>

          {/* Per-Category Side-by-Side Comparison */}
          <View style={styles.rowsContainer}>
            {rows.map((row) => {
              const maxScale = Math.max(row.plannedKcal, row.actualKcal, 1);
              const plannedWidth = Math.round((row.plannedKcal / maxScale) * 100);
              const actualWidth = Math.round((row.actualKcal / maxScale) * 100);
              const diff = row.actualKcal - row.plannedKcal;
              const isOverRow = row.plannedKcal > 0 && row.actualKcal > row.plannedKcal * 1.15;
              const barColor = isOverRow
                ? Colors.danger
                : row.actualKcal > 0
                ? theme.primary
                : theme.border;

              return (
                <View key={row.mealType} style={styles.categoryRow}>
                  <View style={styles.categoryTopRow}>
                    <Text style={styles.categoryLabel}>{row.label}</Text>
                    <View style={styles.categoryNumbers}>
                      <Text style={styles.actualNumber}>{row.actualKcal}</Text>
                      <Text style={styles.plannedNumber}> / {row.plannedKcal} kcal</Text>
                      {row.actualKcal > 0 && (
                        <Text
                          style={[
                            styles.deltaText,
                            {
                              color: isOverRow
                                ? Colors.danger
                                : Math.abs(diff) <= 50
                                ? theme.primary
                                : theme.textMuted,
                            },
                          ]}
                        >
                          {diff > 0 ? ` (+${diff})` : diff < 0 ? ` (${diff})` : ' (Tam)'}
                        </Text>
                      )}
                    </View>
                  </View>

                  {/* Stacked comparison bars */}
                  <View style={styles.dualBarWrap}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.plannedBar,
                          { width: `${plannedWidth}%` },
                        ]}
                      />
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.actualBar,
                          { width: `${actualWidth}%`, backgroundColor: barColor },
                        ]}
                      />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          {/* Balance Day CTA when adherence < 75% or any category > 20% over target */}
          {shouldShowBalanceCta && (
            <TouchableOpacity
              style={styles.balanceCtaPill}
              onPress={handleBalancePress}
              activeOpacity={0.8}
            >
              <AppIcon
                name="chat"
                size={14}
                color={isDarkMode ? '#FCD34D' : '#B45309'}
                strokeWidth={2.2}
              />
              <Text style={styles.balanceCtaText}>Günü Dengele • Danışmana Sor</Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.lg,
      marginBottom: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
      ...Shadows.card,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: Spacing.sm,
    },
    headerLeft: {
      flex: 1,
      marginRight: Spacing.sm,
    },
    eyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 3,
    },
    eyebrowText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: theme.info,
    },
    title: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    subtitle: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
    },
    headerRight: {
      alignItems: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    adherencePill: {
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
    },
    adherencePillText: {
      ...Typography.tiny,
      fontWeight: '700',
    },
    togglePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    toggleText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    overallBarTrack: {
      height: 7,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.full,
      overflow: 'hidden',
      marginBottom: Spacing.sm + 2,
    },
    overallBarTrackCollapsed: {
      marginBottom: 0,
    },
    overallBarFill: {
      height: '100%',
      borderRadius: BorderRadius.full,
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      marginBottom: Spacing.md,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legendDot: {
      width: 8,
      height: 8,
      borderRadius: BorderRadius.full,
    },
    legendText: {
      ...Typography.tiny,
      color: theme.textMuted,
    },
    rowsContainer: {
      gap: Spacing.sm + 2,
    },
    categoryRow: {
      gap: 5,
    },
    categoryTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    categoryLabel: {
      ...Typography.captionBold,
      fontSize: 13,
      color: theme.textPrimary,
    },
    categoryNumbers: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    actualNumber: {
      ...Typography.captionBold,
      color: theme.textPrimary,
    },
    plannedNumber: {
      ...Typography.tiny,
      color: theme.textMuted,
    },
    deltaText: {
      ...Typography.tiny,
      fontWeight: '700',
    },
    dualBarWrap: {
      gap: 3,
    },
    barTrack: {
      height: 5,
      backgroundColor: isDarkMode ? '#0F172A' : theme.surfaceSubtle,
      borderRadius: BorderRadius.full,
      overflow: 'hidden',
    },
    plannedBar: {
      height: '100%',
      backgroundColor: theme.borderDark,
      borderRadius: BorderRadius.full,
    },
    actualBar: {
      height: '100%',
      borderRadius: BorderRadius.full,
    },
    balanceCtaPill: {
      marginTop: Spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: Spacing.sm + 1,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
    },
    balanceCtaText: {
      ...Typography.captionBold,
      fontSize: 12,
      color: isDarkMode ? '#FCD34D' : '#B45309',
    },
  });
