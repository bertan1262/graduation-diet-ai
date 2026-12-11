import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import Svg, { Rect, Line, Text as SvgText } from 'react-native-svg';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { DailyAnalyticsRecord } from '../../types';
import {
  getLocalIsoDate,
  formatTurkishWeekdayShort,
} from '../../utils/dateUtils';
import { AppIcon } from '../common/AppIcon';
import { ChevronIcon } from './planUtils';

export interface ActualDetailsDrawerProps {
  totalFiber: number;
  totalSugar: number;
  totalSodium: number;
  todayCalories: number;
  targetCalories: number;
  dailyHistory: Record<string, DailyAnalyticsRecord>;
  todayDate: Date;
  isDarkMode: boolean;
  onOpenAnalytics?: () => void;
}

const CHART_HEIGHT = 108;

export const ActualDetailsDrawer: React.FC<ActualDetailsDrawerProps> = ({
  totalFiber,
  totalSugar,
  totalSodium,
  todayCalories,
  targetCalories,
  dailyHistory,
  todayDate,
  isDarkMode,
  onOpenAnalytics,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const [isOpen, setIsOpen] = useState(false);

  const { width: screenWidth } = useWindowDimensions();
  const chartWidth = Math.max(220, screenWidth - Spacing.lg * 4 - Spacing.md * 2);

  const weeklyBars = useMemo(() => {
    const items: { label: string; calories: number; isToday: boolean }[] = [];
    for (let daysAgo = 6; daysAgo >= 1; daysAgo--) {
      const d = new Date(
        todayDate.getFullYear(),
        todayDate.getMonth(),
        todayDate.getDate() - daysAgo,
        12,
        0,
        0
      );
      const iso = getLocalIsoDate(d);
      const rec = dailyHistory?.[iso];
      items.push({
        label: formatTurkishWeekdayShort(d),
        calories: rec ? Math.round(rec.calories) : 0,
        isToday: false,
      });
    }
    items.push({
      label: 'Bugün',
      calories: Math.round(todayCalories),
      isToday: true,
    });
    return items;
  }, [dailyHistory, todayCalories, todayDate]);

  const maxKcal = useMemo(() => {
    const highestBar = weeklyBars.reduce((acc, item) => Math.max(acc, item.calories), 0);
    return Math.max(targetCalories * 1.15, highestBar * 1.1, 1500);
  }, [weeklyBars, targetCalories]);

  const targetLineY = CHART_HEIGHT - 20 - (targetCalories / maxKcal) * (CHART_HEIGHT - 28);
  const slotWidth = chartWidth / 7;
  const barWidth = Math.min(22, Math.max(12, slotWidth * 0.48));

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        style={styles.toggleBtn}
        onPress={() => setIsOpen((prev) => !prev)}
        activeOpacity={0.75}
      >
        <View style={styles.toggleLeft}>
          <AppIcon name="layers" size={14} color={theme.textSecondary} />
          <Text style={styles.toggleTitle}>
            Detaylar (Mikro Besinler & Haftalık)
          </Text>
        </View>
        <View style={styles.toggleRight}>
          <Text style={styles.toggleHint}>{isOpen ? 'Gizle' : 'Göster'}</Text>
          <ChevronIcon
            size={15}
            color={isDarkMode ? theme.primary : Colors.primaryDark}
            direction={isOpen ? 'up' : 'down'}
          />
        </View>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.drawerBody}>
          {/* Micronutrients */}
          <Text style={styles.subHeading}>Mikro Besin & Lif</Text>
          <View style={styles.microBox}>
            <View style={styles.microRow}>
              <Text style={styles.microLabel}>Diyet Lifi</Text>
              <Text style={styles.microVal}>{totalFiber}g / 28g</Text>
            </View>
            <View style={styles.microDivider} />
            <View style={styles.microRow}>
              <Text style={styles.microLabel}>Serbest Şeker</Text>
              <Text
                style={[
                  styles.microVal,
                  totalSugar > 35 && { color: Colors.danger },
                ]}
              >
                {totalSugar}g / 35g (limit)
              </Text>
            </View>
            <View style={styles.microDivider} />
            <View style={styles.microRow}>
              <Text style={styles.microLabel}>Sodyum / Tuz</Text>
              <Text
                style={[
                  styles.microVal,
                  totalSodium > 2300 && { color: Colors.danger },
                ]}
              >
                {totalSodium}mg / 2300mg
              </Text>
            </View>
          </View>

          {/* 7-Day Calorie Trend Mini Chart */}
          <View style={styles.weeklyHeaderRow}>
            <Text style={styles.subHeading}>Son 7 Gün Kalori Trendi</Text>
            {onOpenAnalytics && (
              <TouchableOpacity onPress={onOpenAnalytics} activeOpacity={0.75}>
                <Text style={styles.openAnalyticsLink}>Tam Analiz</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.chartBox}>
            <Svg width={chartWidth} height={CHART_HEIGHT}>
              {/* Target reference dashed line */}
              <Line
                x1={0}
                y1={targetLineY}
                x2={chartWidth}
                y2={targetLineY}
                stroke={theme.primary}
                strokeWidth={1}
                strokeDasharray="4,4"
                opacity={0.7}
              />

              {weeklyBars.map((item, idx) => {
                const drawableH = CHART_HEIGHT - 28;
                const barH =
                  item.calories > 0
                    ? Math.max(4, (item.calories / maxKcal) * drawableH)
                    : 3;
                const x = idx * slotWidth + (slotWidth - barWidth) / 2;
                const y = CHART_HEIGHT - 20 - barH;
                const isOver = item.calories > targetCalories * 1.1;
                const fillColor = item.isToday
                  ? isOver
                    ? Colors.danger
                    : theme.primary
                  : item.calories > 0
                  ? isDarkMode
                    ? '#475569'
                    : '#94A3B8'
                  : theme.border;

                return (
                  <React.Fragment key={`${item.label}-${idx}`}>
                    <Rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={4}
                      fill={fillColor}
                    />
                    <SvgText
                      x={idx * slotWidth + slotWidth / 2}
                      y={CHART_HEIGHT - 4}
                      fontSize={10}
                      fontWeight={item.isToday ? '700' : '500'}
                      fill={item.isToday ? theme.textPrimary : theme.textMuted}
                      textAnchor="middle"
                    >
                      {item.label}
                    </SvgText>
                  </React.Fragment>
                );
              })}
            </Svg>
            <Text style={styles.chartCaption}>
              Kesikli çizgi günlük hedef ({Math.round(targetCalories)} kcal)
            </Text>
          </View>
        </View>
      )}
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    wrapper: {
      marginTop: Spacing.md,
    },
    toggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.sm + 1,
      paddingHorizontal: Spacing.md,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
    },
    toggleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
      flex: 1,
    },
    toggleTitle: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textSecondary,
    },
    toggleRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    toggleHint: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    drawerBody: {
      marginTop: Spacing.sm,
      padding: Spacing.md,
      backgroundColor: isDarkMode ? '#0F172A' : '#F8FAFC',
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
    },
    subHeading: {
      ...Typography.tiny,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      color: theme.textMuted,
      marginBottom: Spacing.xs + 2,
    },
    microBox: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      marginBottom: Spacing.md,
    },
    microRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 3,
    },
    microLabel: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textPrimary,
    },
    microVal: {
      ...Typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    microDivider: {
      height: 1,
      backgroundColor: theme.border,
      marginVertical: 4,
    },
    weeklyHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.xs,
    },
    openAnalyticsLink: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    chartBox: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
      borderColor: theme.border,
      padding: Spacing.sm + 2,
      alignItems: 'center',
    },
    chartCaption: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textMuted,
      marginTop: 4,
    },
  });
