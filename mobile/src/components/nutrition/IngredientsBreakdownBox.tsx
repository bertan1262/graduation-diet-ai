import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { IngredientEstimate } from '../../types';
import { AppIcon } from '../common/AppIcon';

export interface IngredientsBreakdownBoxProps {
  ingredients: IngredientEstimate[];
  scaleRatio: number;
  isDarkMode: boolean;
}

const DOT_PALETTE = [
  '#10B981',
  '#3B82F6',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
];

export const IngredientsBreakdownBox: React.FC<IngredientsBreakdownBoxProps> = ({
  ingredients,
  scaleRatio,
  isDarkMode,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  if (!ingredients || ingredients.length === 0) {
    return null;
  }

  const safeRatio = Number.isFinite(scaleRatio) && scaleRatio > 0 ? scaleRatio : 1;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleGroup}>
          <View style={styles.iconPill}>
            <AppIcon name="layers" size={15} color={theme.primary} strokeWidth={2.2} />
          </View>
          <Text style={styles.headerTitle}>Tahmini İçerikler & Gramajlar</Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>{ingredients.length} içerik</Text>
        </View>
      </View>

      <View style={styles.list}>
        {ingredients.map((ing, idx) => {
          const scaledGrams = Math.max(1, Math.round(ing.grams * safeRatio));
          const hasCalories =
            typeof ing.calories === 'number' && Number.isFinite(ing.calories) && ing.calories >= 0;
          const scaledCalories = hasCalories ? Math.round((ing.calories || 0) * safeRatio) : null;
          const dotColor = DOT_PALETTE[idx % DOT_PALETTE.length];

          return (
            <View
              key={`${ing.name}-${idx}`}
              style={[styles.itemRow, idx < ingredients.length - 1 && styles.itemRowDivider]}
            >
              <View style={styles.itemLeft}>
                <View style={[styles.dot, { backgroundColor: dotColor }]} />
                <Text style={styles.itemName} numberOfLines={2}>
                  {ing.name}
                </Text>
              </View>

              <View style={styles.itemRight}>
                {scaledCalories !== null && (
                  <Text style={styles.kcalText}>{scaledCalories} kcal</Text>
                )}
                <View style={styles.gramsPill}>
                  <Text style={styles.gramsPillText}>{scaledGrams} g</Text>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: Spacing.md,
      ...Shadows.subtle,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
      paddingBottom: Spacing.xs + 2,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    headerTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: Spacing.sm,
    },
    iconPill: {
      width: 26,
      height: 26,
      borderRadius: BorderRadius.sm,
      backgroundColor: theme.primaryMuted,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.xs + 2,
    },
    headerTitle: {
      ...Typography.captionBold,
      fontSize: 13,
      color: theme.textPrimary,
    },
    countBadge: {
      backgroundColor: theme.surfaceSubtle,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 2,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.border,
    },
    countBadgeText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: theme.textMuted,
    },
    list: {
      flexDirection: 'column',
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.xs + 2,
    },
    itemRowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    itemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      paddingRight: Spacing.sm,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: Spacing.sm,
    },
    itemName: {
      ...Typography.caption,
      fontSize: 13,
      fontWeight: '500',
      color: theme.textPrimary,
      flex: 1,
    },
    itemRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
    },
    kcalText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: theme.textMuted,
    },
    gramsPill: {
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryMuted,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : Colors.primaryLight,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 2,
      borderRadius: BorderRadius.full,
      minWidth: 50,
      alignItems: 'center',
    },
    gramsPillText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
  });
