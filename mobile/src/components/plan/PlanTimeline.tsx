import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { DietPlan, DietPlanSlot, DietPlanSlotId } from '../../types';
import { AppIcon } from '../common/AppIcon';
import {
  formatExchangePortions,
  RefreshIcon,
  ClockIcon,
  ChevronIcon,
} from './planUtils';

export interface PlanTimelineProps {
  plan: DietPlan;
  todayCompletions: Partial<Record<DietPlanSlotId, string>>;
  highlightedSlotId: DietPlanSlotId | null;
  regeneratingSlotId: DietPlanSlotId | null;
  isDarkMode: boolean;
  defaultExpanded?: boolean;
  onMarkEaten: (slotId: DietPlanSlotId) => void;
  onUnmarkEaten: (slotId: DietPlanSlotId) => void;
  onRegenerateSlot: (slotId: DietPlanSlotId) => void;
}

export const PlanTimeline: React.FC<PlanTimelineProps> = ({
  plan,
  todayCompletions,
  highlightedSlotId,
  regeneratingSlotId,
  isDarkMode,
  defaultExpanded = false,
  onMarkEaten,
  onUnmarkEaten,
  onRegenerateSlot,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const [isSectionExpanded, setIsSectionExpanded] = useState(defaultExpanded);
  const [expandedOverride, setExpandedOverride] = useState<{
    planId: string;
    slotId: DietPlanSlotId | null;
  } | null>(null);
  const [showTips, setShowTips] = useState(false);

  const expandedSlotId =
    expandedOverride && expandedOverride.planId === plan.id
      ? expandedOverride.slotId
      : highlightedSlotId;

  const completedCount = plan.slots.filter((s) => Boolean(todayCompletions[s.slotId])).length;

  const nextSlot = useMemo(() => {
    if (highlightedSlotId) {
      const found = plan.slots.find((s) => s.slotId === highlightedSlotId);
      if (found) return found;
    }
    return plan.slots.find((s) => !todayCompletions[s.slotId]) ?? null;
  }, [plan.slots, highlightedSlotId, todayCompletions]);

  const toggleSection = () => {
    Haptics.selectionAsync().catch(() => {});
    setIsSectionExpanded((prev) => !prev);
  };

  const toggleExpand = (slotId: DietPlanSlotId) => {
    setExpandedOverride({
      planId: plan.id,
      slotId: expandedSlotId === slotId ? null : slotId,
    });
  };

  const handleToggleDone = (slot: DietPlanSlot, isDone: boolean) => {
    if (isDone) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onUnmarkEaten(slot.slotId);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onMarkEaten(slot.slotId);
    }
  };

  const collapsedPreviewText = nextSlot
    ? `Sıradaki: ${nextSlot.label} (${nextSlot.time}) • ${
        nextSlot.instructions[0] ?? `${Math.round(nextSlot.targetKcal)} kcal`
      }`
    : 'Bugünkü tüm plan öğünleri tamamlandı';

  return (
    <View style={styles.card}>
      {/* Collapsible Section Header */}
      <TouchableOpacity
        style={[
          styles.headerRow,
          !isSectionExpanded && styles.headerRowCollapsed,
        ]}
        onPress={toggleSection}
        activeOpacity={0.78}
      >
        <View style={styles.headerLeft}>
          <View style={styles.sectionEyebrowRow}>
            <AppIcon
              name="plan"
              size={13}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
            />
            <Text style={styles.sectionEyebrow}>YAPMAN GEREKENLER</Text>
          </View>
          <Text style={styles.sectionTitle}>Günlük Plan Akışı</Text>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.counterChip}>
            <Text style={styles.counterChipText}>
              {completedCount}/{plan.slots.length} Tamam
            </Text>
          </View>
          <View style={styles.togglePill}>
            <Text style={styles.toggleText}>
              {isSectionExpanded ? 'Gizle' : 'Göster'}
            </Text>
            <ChevronIcon
              size={15}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
              direction={isSectionExpanded ? 'up' : 'down'}
            />
          </View>
        </View>
      </TouchableOpacity>

      {/* Crisp 1-line next-meal preview when collapsed */}
      {!isSectionExpanded && (
        <TouchableOpacity
          style={styles.collapsedPreviewRow}
          onPress={toggleSection}
          activeOpacity={0.78}
        >
          {nextSlot ? (
            <ClockIcon
              size={13}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
            />
          ) : (
            <AppIcon
              name="check"
              size={13}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
              strokeWidth={2.6}
            />
          )}
          <Text style={styles.collapsedPreviewText} numberOfLines={1}>
            {collapsedPreviewText}
          </Text>
        </TouchableOpacity>
      )}

      {/* 6-Slot Interactive Timeline */}
      {isSectionExpanded && (
        <>
          <View style={styles.timelineList}>
        {plan.slots.map((slot, index) => {
          const isDone = Boolean(todayCompletions[slot.slotId]);
          const isHighlighted = slot.slotId === highlightedSlotId && !isDone;
          const isExpanded = expandedSlotId === slot.slotId;
          const isRegenerating = regeneratingSlotId === slot.slotId;
          const isLast = index === plan.slots.length - 1;
          const previewInstruction =
            slot.instructions.length > 0 ? slot.instructions[0] : 'Öğün detayı için dokun';

          return (
            <View key={slot.slotId} style={styles.timelineRow}>
              {/* Left Rail: Time + Dot + Connector */}
              <View style={styles.railCol}>
                <Text
                  style={[
                    styles.timeText,
                    isHighlighted && styles.timeTextActive,
                    isDone && styles.timeTextDone,
                  ]}
                >
                  {slot.time}
                </Text>
                <View style={styles.railLineWrap}>
                  <View
                    style={[
                      styles.railDot,
                      isDone && styles.railDotDone,
                      isHighlighted && styles.railDotActive,
                    ]}
                  >
                    {isDone && (
                      <AppIcon name="check" size={9} color="#FFFFFF" strokeWidth={3} />
                    )}
                  </View>
                  {!isLast && (
                    <View
                      style={[
                        styles.railLine,
                        isDone && styles.railLineDone,
                      ]}
                    />
                  )}
                </View>
              </View>

              {/* Right Card */}
              <View
                style={[
                  styles.slotCard,
                  isHighlighted && styles.slotCardHighlighted,
                  isDone && styles.slotCardDone,
                ]}
              >
                <TouchableOpacity
                  style={styles.slotHeaderTap}
                  onPress={() => toggleExpand(slot.slotId)}
                  activeOpacity={0.75}
                >
                  <View style={styles.slotTitleGroup}>
                    <View style={styles.slotNameRow}>
                      <Text
                        style={[
                          styles.slotLabel,
                          isDone && styles.slotLabelDone,
                        ]}
                        numberOfLines={1}
                      >
                        {slot.label}
                      </Text>
                      <Text style={styles.slotKcal}>{Math.round(slot.targetKcal)} kcal</Text>
                    </View>
                    {!isExpanded && (
                      <Text style={styles.slotPreview} numberOfLines={1}>
                        {previewInstruction}
                      </Text>
                    )}
                  </View>

                  <View style={styles.slotRightActions}>
                    <TouchableOpacity
                      style={[
                        styles.checkPill,
                        isDone && styles.checkPillDone,
                      ]}
                      onPress={() => handleToggleDone(slot, isDone)}
                      activeOpacity={0.8}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <AppIcon
                        name="check"
                        size={12}
                        color={
                          isDone
                            ? '#FFFFFF'
                            : isDarkMode
                            ? theme.primary
                            : Colors.primaryDark
                        }
                        strokeWidth={2.5}
                      />
                      <Text
                        style={[
                          styles.checkPillText,
                          isDone && styles.checkPillTextDone,
                        ]}
                      >
                        {isDone ? 'Yendi' : 'Yedim'}
                      </Text>
                    </TouchableOpacity>

                    <ChevronIcon
                      size={15}
                      color={theme.textMuted}
                      direction={isExpanded ? 'up' : 'down'}
                    />
                  </View>
                </TouchableOpacity>

                {/* Expanded Details: Instructions + Exchanges + Swap */}
                {isExpanded && (
                  <View style={styles.expandedBody}>
                    <View style={styles.expandedInstructions}>
                      {slot.instructions.map((line, i) => (
                        <View key={`${slot.slotId}-line-${i}`} style={styles.insRow}>
                          <View
                            style={[
                              styles.insDot,
                              isDone && { backgroundColor: theme.textMuted },
                            ]}
                          />
                          <Text style={styles.insText}>{line}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Exchange Summary Pills */}
                    {slot.exchanges.length > 0 && (
                      <View style={styles.exchangePillsWrap}>
                        {slot.exchanges.map((ex, idx) => (
                          <View
                            key={`${slot.slotId}-ex-${ex.foodId}-${idx}`}
                            style={styles.exchangePill}
                          >
                            <Text style={styles.exchangePillText}>
                              {formatExchangePortions(ex.portions)} {ex.label}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Macro strip + Swap action */}
                    <View style={styles.expandedFooter}>
                      <Text style={styles.macroSummaryText}>
                        P {Math.round(slot.proteinG)}g • K {Math.round(slot.carbsG)}g • Y{' '}
                        {Math.round(slot.fatG)}g
                      </Text>

                      <TouchableOpacity
                        style={[
                          styles.slotSwapBtn,
                          isRegenerating && styles.slotSwapBtnDisabled,
                        ]}
                        onPress={() => {
                          if (isRegenerating) return;
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          onRegenerateSlot(slot.slotId);
                        }}
                        disabled={isRegenerating}
                        activeOpacity={0.75}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        {isRegenerating ? (
                          <ActivityIndicator size="small" color={theme.textSecondary} />
                        ) : (
                          <RefreshIcon size={13} color={theme.textSecondary} />
                        )}
                        <Text style={styles.slotSwapBtnText}>
                          {isRegenerating ? 'Yenileniyor' : 'Değiştir'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

          {/* Optional collapsible plan tips */}
          {plan.tips && plan.tips.length > 0 && (
            <View style={styles.tipsSection}>
              <TouchableOpacity
                style={styles.tipsToggle}
                onPress={() => setShowTips((prev) => !prev)}
                activeOpacity={0.75}
              >
                <View style={styles.tipsToggleLeft}>
                  <AppIcon name="leaf" size={14} color={theme.primary} />
                  <Text style={styles.tipsToggleText}>
                    Diyetisyen Notları ({plan.tips.length})
                  </Text>
                </View>
                <ChevronIcon
                  size={15}
                  color={theme.textMuted}
                  direction={showTips ? 'up' : 'down'}
                />
              </TouchableOpacity>

              {showTips && (
                <View style={styles.tipsList}>
                  {plan.tips.map((tip, idx) => (
                    <View key={`tip-${idx}`} style={styles.tipRow}>
                      <View style={styles.tipDot} />
                      <Text style={styles.tipText}>{tip}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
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
      gap: Spacing.sm,
      marginBottom: Spacing.md,
    },
    headerRowCollapsed: {
      marginBottom: Spacing.sm,
    },
    headerLeft: {
      flex: 1,
    },
    headerRight: {
      alignItems: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    sectionEyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 3,
    },
    sectionEyebrow: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    sectionTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    counterChip: {
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
    },
    counterChipText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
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
    collapsedPreviewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: Spacing.sm,
      borderRadius: BorderRadius.lg,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    collapsedPreviewText: {
      ...Typography.caption,
      fontSize: 12,
      color: theme.textSecondary,
      flex: 1,
    },
    timelineList: {
      gap: 2,
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    railCol: {
      width: 50,
      alignItems: 'center',
      marginRight: Spacing.xs + 2,
    },
    timeText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: theme.textMuted,
      marginTop: 10,
      marginBottom: 4,
    },
    timeTextActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    timeTextDone: {
      color: theme.textMuted,
    },
    railLineWrap: {
      flex: 1,
      alignItems: 'center',
    },
    railDot: {
      width: 14,
      height: 14,
      borderRadius: BorderRadius.full,
      borderWidth: 2,
      borderColor: theme.borderDark,
      backgroundColor: theme.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    railDotActive: {
      borderColor: theme.primary,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
    },
    railDotDone: {
      borderColor: theme.primary,
      backgroundColor: theme.primary,
    },
    railLine: {
      width: 2,
      flex: 1,
      minHeight: 16,
      backgroundColor: theme.border,
      marginVertical: 2,
    },
    railLineDone: {
      backgroundColor: isDarkMode ? '#047857' : '#A7F3D0',
    },
    slotCard: {
      flex: 1,
      backgroundColor: isDarkMode ? '#0F172A' : '#F8FAFC',
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: Spacing.sm,
      overflow: 'hidden',
    },
    slotCardHighlighted: {
      borderColor: theme.primary,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.08)' : '#F0FDF4',
    },
    slotCardDone: {
      opacity: 0.85,
      borderColor: isDarkMode ? '#1E3A32' : '#D1FAE5',
    },
    slotHeaderTap: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      gap: Spacing.sm,
    },
    slotTitleGroup: {
      flex: 1,
    },
    slotNameRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: Spacing.xs + 2,
      flexWrap: 'wrap',
    },
    slotLabel: {
      ...Typography.bodyBold,
      fontSize: 14,
      color: theme.textPrimary,
    },
    slotLabelDone: {
      textDecorationLine: 'line-through',
      color: theme.textMuted,
    },
    slotKcal: {
      ...Typography.tiny,
      fontWeight: '600',
      color: theme.textMuted,
    },
    slotPreview: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textSecondary,
      marginTop: 2,
    },
    slotRightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    checkPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 5,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      borderWidth: 1,
      borderColor: isDarkMode ? '#047857' : 'transparent',
    },
    checkPillDone: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
    checkPillText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    checkPillTextDone: {
      color: '#FFFFFF',
    },
    expandedBody: {
      paddingHorizontal: Spacing.md,
      paddingBottom: Spacing.md,
      paddingTop: Spacing.xs,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    expandedInstructions: {
      gap: 5,
      marginBottom: Spacing.sm,
    },
    insRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.xs + 2,
    },
    insDot: {
      width: 5,
      height: 5,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.primary,
      marginTop: 7,
      flexShrink: 0,
    },
    insText: {
      ...Typography.caption,
      fontSize: 13,
      lineHeight: 19,
      color: theme.textPrimary,
      flex: 1,
    },
    exchangePillsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: Spacing.sm,
    },
    exchangePill: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
    },
    exchangePillText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    expandedFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: Spacing.xs,
    },
    macroSummaryText: {
      ...Typography.tiny,
      color: theme.textMuted,
      fontWeight: '600',
    },
    slotSwapBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.borderDark,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 5,
      borderRadius: BorderRadius.full,
    },
    slotSwapBtnDisabled: {
      opacity: 0.6,
    },
    slotSwapBtnText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: theme.textSecondary,
    },
    tipsSection: {
      marginTop: Spacing.sm,
      paddingTop: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    tipsToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.xs,
    },
    tipsToggleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    tipsToggleText: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textSecondary,
    },
    tipsList: {
      marginTop: Spacing.xs,
      gap: 6,
      padding: Spacing.sm + 2,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.md,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.xs + 2,
    },
    tipDot: {
      width: 5,
      height: 5,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.primary,
      marginTop: 6,
    },
    tipText: {
      ...Typography.caption,
      fontSize: 12,
      color: theme.textSecondary,
      flex: 1,
    },
  });
