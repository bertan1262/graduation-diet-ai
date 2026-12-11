import React, { useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LoggedMealItem, MealType } from '../../types';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { MealItemCard } from './MealItemCard';
import { useDietStore } from '../../store/useDietStore';
import { AppIcon, AppIconName } from '../common/AppIcon';

export interface MealSectionProps {
  title: string;
  icon?: string;
  iconName?: AppIconName;
  mealType: MealType;
  meals: LoggedMealItem[];
  onDeleteMeal: (id: string) => void;
  onQuickAdd: (mealType: MealType) => void;
  onEditMeal?: (meal: LoggedMealItem) => void;
}

function getMealSectionIconMeta(
  mealType: MealType,
  isDarkMode: boolean,
  explicitName?: AppIconName
): { name: AppIconName; color: string; bg: string } {
  switch (mealType) {
    case 'breakfast':
      return {
        name: explicitName ?? 'sun',
        color: isDarkMode ? '#FCD34D' : '#D97706',
        bg: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      };
    case 'lunch':
      return {
        name: explicitName ?? 'utensils',
        color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
        bg: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
      };
    case 'dinner':
      return {
        name: explicitName ?? 'moon',
        color: isDarkMode ? '#A5B4FC' : '#4F46E5',
        bg: isDarkMode ? 'rgba(99, 102, 241, 0.18)' : '#EEF2FF',
      };
    case 'snack':
    default:
      return {
        name: explicitName ?? 'leaf',
        color: isDarkMode ? '#34D399' : '#059669',
        bg: isDarkMode ? 'rgba(16, 185, 129, 0.14)' : '#D1FAE5',
      };
  }
}

export const MealSection: React.FC<MealSectionProps> = ({
  title,
  iconName,
  mealType,
  meals,
  onDeleteMeal,
  onQuickAdd,
  onEditMeal,
}) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const categoryCalories = meals.reduce((acc, m) => acc + m.calories, 0);
  const iconMeta = getMealSectionIconMeta(mealType, isDarkMode, iconName);

  const handlePressAdd = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onQuickAdd(mealType);
  };

  return (
    <View style={styles.sectionContainer}>
      {/* Section Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View style={[styles.iconBadge, { backgroundColor: iconMeta.bg }]}>
            <AppIcon name={iconMeta.name} size={16} color={iconMeta.color} strokeWidth={2.2} />
          </View>
          <View>
            <Text style={styles.titleText}>{title}</Text>
            <Text style={styles.calorieSubText}>
              {categoryCalories > 0 ? `${categoryCalories} kcal` : '0 kcal'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={handlePressAdd}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <AppIcon
            name="plus"
            size={13}
            color={isDarkMode ? '#93C5FD' : Colors.primaryDark}
            strokeWidth={2.5}
          />
          <Text style={styles.addButtonText}>Ekle</Text>
        </TouchableOpacity>
      </View>

      {/* Meals List or Modernized Interactive Empty State Slot */}
      {meals.length > 0 ? (
        <View style={styles.mealsList}>
          {meals.map((meal) => (
            <MealItemCard
              key={meal.id}
              meal={meal}
              onDelete={onDeleteMeal}
              onEdit={onEditMeal}
            />
          ))}
        </View>
      ) : (
        <TouchableOpacity
          style={styles.emptyContainer}
          onPress={handlePressAdd}
          activeOpacity={0.75}
        >
          <View style={styles.emptyLeftGroup}>
            <View style={[styles.emptyIconBadge, { backgroundColor: iconMeta.bg }]}>
              <AppIcon name={iconMeta.name} size={15} color={iconMeta.color} strokeWidth={2.1} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyTitle}>Henüz {title} eklenmedi</Text>
              <Text style={styles.emptySubText}>Tabağını kaydetmek için dokun</Text>
            </View>
          </View>
          <View style={styles.emptyActionPill}>
            <Text style={styles.emptyActionText}>+ Hızlı Ekle</Text>
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    sectionContainer: {
      marginBottom: Spacing.md + 2,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.xs + 2,
      paddingHorizontal: Spacing.xs,
    },
    titleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconBadge: {
      width: 32,
      height: 32,
      borderRadius: BorderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.sm,
    },
    titleText: {
      ...Typography.bodyBold,
      color: theme.textPrimary,
    },
    calorieSubText: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 1,
    },
    addButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDarkMode ? '#1E293B' : Colors.primaryLight,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.xs,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: isDarkMode ? '#334155' : 'transparent',
    },
    addButtonText: {
      ...Typography.captionBold,
      color: isDarkMode ? '#93C5FD' : Colors.primaryDark,
    },
    mealsList: {
      marginTop: 2,
    },
    emptyContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: isDarkMode ? '#0F172A' : theme.surfaceSubtle,
      borderWidth: 1.5,
      borderColor: isDarkMode ? '#334155' : theme.border,
      borderStyle: 'dashed',
      borderRadius: BorderRadius.xl,
      paddingVertical: Spacing.md - 2,
      paddingHorizontal: Spacing.md,
      marginTop: 4,
    },
    emptyLeftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    emptyIconBadge: {
      width: 30,
      height: 30,
      borderRadius: BorderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.sm,
      opacity: 0.9,
    },
    emptyTitle: {
      ...Typography.captionBold,
      color: theme.textSecondary,
    },
    emptySubText: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 1,
    },
    emptyActionPill: {
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 5,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? '#1E3A8A' : Colors.primaryLight,
    },
    emptyActionText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? '#93C5FD' : Colors.primaryDark,
    },
  });
