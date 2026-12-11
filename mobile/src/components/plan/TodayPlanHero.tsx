import React, { useMemo, useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { DietPlan, DietPlanSlotId } from '../../types';
import { AppIcon } from '../common/AppIcon';
import {
  getHighlightedSlotId,
  getSlotTimingBadge,
  formatPlanProfileBadge,
  RefreshIcon,
  ClockIcon,
  ChevronIcon,
} from './planUtils';

export interface TodayPlanHeroProps {
  plan: DietPlan | null;
  status: 'idle' | 'generating' | 'error';
  todayCompletions: Partial<Record<DietPlanSlotId, string>>;
  regeneratingSlotId: DietPlanSlotId | null;
  now: Date;
  isDarkMode: boolean;
  onMarkEaten: (slotId: DietPlanSlotId) => void;
  onRegenerateSlot: (slotId: DietPlanSlotId) => void;
  onOpenNewPlan: () => void;
}

export const TodayPlanHero: React.FC<TodayPlanHeroProps> = ({
  plan,
  status,
  todayCompletions,
  regeneratingSlotId,
  now,
  isDarkMode,
  onMarkEaten,
  onRegenerateSlot,
  onOpenNewPlan,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const totalSlots = plan?.slots.length ?? 0;
  const completedCount = useMemo(() => {
    if (!plan) return 0;
    return plan.slots.filter((slot) => Boolean(todayCompletions[slot.slotId])).length;
  }, [plan, todayCompletions]);

  const highlightedSlotId = useMemo(
    () => getHighlightedSlotId(plan, todayCompletions, now),
    [plan, todayCompletions, now]
  );

  const highlightedSlot = useMemo(() => {
    if (!plan || !highlightedSlotId) return null;
    return plan.slots.find((s) => s.slotId === highlightedSlotId) ?? null;
  }, [plan, highlightedSlotId]);

  const [pulseAnim] = useState(() => new Animated.Value(0.55));
  const [generatingStage, setGeneratingStage] = useState<0 | 1>(0);
  const [isExpanded, setIsExpanded] = useState(true);

  useEffect(() => {
    if (status !== 'generating') {
      pulseAnim.setValue(1);
      return;
    }

    const resetTimer = setTimeout(() => setGeneratingStage(0), 0);
    const stageTimer = setTimeout(() => setGeneratingStage(1), 3200);

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    return () => {
      loop.stop();
      clearTimeout(resetTimer);
      clearTimeout(stageTimer);
    };
  }, [status, pulseAnim]);

  const activeGeneratingStatusText =
    'Değişim porsiyonları hesaplanıyor → Türk mutfağı öğünleri hazırlanıyor (~15 sn)';

  // 1. Loading skeleton while generating initial plan
  if (status === 'generating' && !plan) {
    return (
      <View style={styles.heroCard}>
        <View style={styles.loadingHeaderRow}>
          <Animated.View style={[styles.iconCircle, { opacity: pulseAnim }]}>
            <ActivityIndicator size="small" color={theme.primary} />
          </Animated.View>
          <View style={styles.loadingTitleGroup}>
            <Text style={styles.loadingTitle}>Kişisel diyet planın hazırlanıyor...</Text>
            <Text style={styles.loadingSub}>{activeGeneratingStatusText}</Text>
          </View>
        </View>

        <View style={styles.stepsProgressRow}>
          <View style={[styles.stepPill, styles.stepPillActive]}>
            <View style={[styles.stepDot, { backgroundColor: theme.primary }]} />
            <Text style={[styles.stepPillText, styles.stepPillTextActive]}>
              1. Değişim porsiyonları
            </Text>
          </View>
          <View style={[styles.stepPill, generatingStage === 1 && styles.stepPillActive]}>
            <View
              style={[
                styles.stepDot,
                { backgroundColor: generatingStage === 1 ? theme.primary : theme.borderDark },
              ]}
            />
            <Text
              style={[
                styles.stepPillText,
                generatingStage === 1 && styles.stepPillTextActive,
              ]}
            >
              2. Türk mutfağı öğünleri
            </Text>
          </View>
        </View>

        <Animated.View style={[styles.skeletonBox, { opacity: pulseAnim }]}>
          <View style={[styles.skeletonLine, { width: '48%' }]} />
          <View style={[styles.skeletonLine, { width: '92%' }]} />
          <View style={[styles.skeletonLine, { width: '76%' }]} />
        </Animated.View>
      </View>
    );
  }

  // 2. Empty state CTA when no active diet plan exists
  if (!plan) {
    return (
      <View style={styles.heroCard}>
        <View style={styles.eyebrowRow}>
          <View style={styles.eyebrowBadge}>
            <AppIcon name="plan" size={13} color={isDarkMode ? theme.primary : Colors.primaryDark} />
            <Text style={styles.eyebrowText}>BUGÜNÜN PLANI</Text>
          </View>
        </View>

        <Text style={styles.emptyTitle}>Henüz günlük planın yok</Text>
        <Text style={styles.emptyDesc}>
          {status === 'error'
            ? 'Plan oluşturulurken geçici bir sorun oluştu. Tekrar deneyerek kişisel 6 öğünlük planını hemen alabilirsin.'
            : 'Kalori hedefin ve tercihlerine göre net porsiyonlu, kolay uygulanabilir 6 öğünlük günlük planını oluştur.'}
        </Text>

        <TouchableOpacity
          style={[styles.ctaButton, status === 'generating' && styles.ctaButtonDisabled]}
          onPress={() => {
            if (status === 'generating') return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onOpenNewPlan();
          }}
          disabled={status === 'generating'}
          activeOpacity={0.85}
        >
          <AppIcon name="sparkles" size={17} color={theme.textInverse} />
          <Text style={styles.ctaButtonText}>Kişisel Planını Oluştur</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const allCompleted = totalSlots > 0 && completedCount === totalSlots;
  const progressPercent = totalSlots > 0 ? Math.round((completedCount / totalSlots) * 100) : 0;
  const isRegeneratingHighlighted =
    Boolean(highlightedSlot) && regeneratingSlotId === highlightedSlot?.slotId;
  const firstTip = plan.tips && plan.tips.length > 0 ? plan.tips[0] : null;
  const profileBadgeText = formatPlanProfileBadge(plan.intensity, plan.proteinLevel);

  const toggleExpanded = () => {
    Haptics.selectionAsync().catch(() => {});
    setIsExpanded((prev) => !prev);
  };

  return (
    <View style={styles.heroCard}>
      {/* Collapsible Plan Header: Title, Target Kcal, AI & Intensity/Protein Badges */}
      <TouchableOpacity
        style={styles.planTopRow}
        onPress={toggleExpanded}
        activeOpacity={0.8}
      >
        <View style={styles.planTitleCol}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowBadge}>
              <AppIcon
                name="plan"
                size={12}
                color={isDarkMode ? theme.primary : Colors.primaryDark}
              />
              <Text style={styles.eyebrowText}>BUGÜNÜN PLANI</Text>
            </View>
            <View style={styles.aiBadge}>
              <AppIcon
                name={plan.aiAvailable ? 'sparkles' : 'shield'}
                size={11}
                color={plan.aiAvailable ? Colors.calories : theme.info}
              />
              <Text style={styles.aiBadgeText}>
                {plan.aiAvailable ? 'AI Plan' : 'Değişim Motoru'}
              </Text>
            </View>
          </View>

          <Text style={styles.planTitle} numberOfLines={isExpanded ? 2 : 1}>
            {plan.title}
          </Text>

          <View style={styles.planMetaRow}>
            <Text style={styles.planMeta}>
              Hedef {Math.round(plan.targetKcal)} kcal • {completedCount}/{totalSlots} öğün
              {isExpanded && plan.styleNote ? ` • ${plan.styleNote}` : ''}
            </Text>
          </View>

          {Boolean(profileBadgeText) && (
            <View style={styles.profileBadgePill}>
              <AppIcon
                name="target"
                size={11}
                color={isDarkMode ? '#6EE7B7' : Colors.primaryDark}
              />
              <Text style={styles.profileBadgeText}>{profileBadgeText}</Text>
            </View>
          )}
        </View>

        <View style={styles.collapseTogglePill}>
          <Text style={styles.collapseToggleText}>
            {isExpanded ? 'Gizle' : 'Göster'}
          </Text>
          <ChevronIcon
            size={15}
            color={isDarkMode ? theme.primary : Colors.primaryDark}
            direction={isExpanded ? 'up' : 'down'}
          />
        </View>
      </TouchableOpacity>

      {/* Generating overlay pill when refreshing an existing plan */}
      {status === 'generating' && (
        <Animated.View style={[styles.refreshingBanner, { opacity: pulseAnim }]}>
          <ActivityIndicator size="small" color={theme.primary} />
          <View style={styles.refreshingTextCol}>
            <Text style={styles.refreshingTitle}>
              {generatingStage === 0
                ? 'Adım 1/2 • Değişim porsiyonları hesaplanıyor'
                : 'Adım 2/2 • Türk mutfağı öğünleri hazırlanıyor (~15 sn)'}
            </Text>
            <Text style={styles.refreshingSub}>{activeGeneratingStatusText}</Text>
          </View>
        </Animated.View>
      )}

      {/* Slim completion progress bar (always visible) */}
      <View
        style={[
          styles.progressBarWrap,
          !isExpanded && styles.progressBarWrapCollapsed,
        ]}
      >
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
        <Text style={styles.progressLabel}>
          {isExpanded ? `%${progressPercent}` : `${completedCount}/${totalSlots}`}
        </Text>
      </View>

      {isExpanded && (
        <>
          {Boolean(plan.summary && plan.summary.trim()) && (
            <Text style={styles.planSummaryText}>{plan.summary.trim()}</Text>
          )}

          {/* Günün AI İpucu */}
          {Boolean(firstTip) && (
            <View style={styles.tipBanner}>
              <View style={styles.tipBannerIcon}>
                <AppIcon
                  name="sparkles"
                  size={13}
                  color={isDarkMode ? '#6EE7B7' : Colors.primaryDark}
                />
              </View>
              <View style={styles.tipBannerTextCol}>
                <Text style={styles.tipBannerLabel}>GÜNÜN AI İPUCU</Text>
                <Text style={styles.tipBannerText}>{firstTip}</Text>
              </View>
            </View>
          )}

          {/* All 6 slots completed celebration OR Highlighted next/current slot */}
          {allCompleted ? (
            <View style={styles.completedBox}>
              <View style={styles.completedIconCircle}>
                <AppIcon name="check" size={20} color="#FFFFFF" strokeWidth={2.5} />
              </View>
              <View style={styles.completedTextCol}>
                <Text style={styles.completedTitle}>Bugünkü tüm öğünlerini tamamladın</Text>
                <Text style={styles.completedDesc}>
                  {plan.summary || '6 öğünlük planına eksiksiz uydun. Harika bir beslenme disiplini!'}
                </Text>
              </View>
            </View>
          ) : highlightedSlot ? (
            <View style={styles.slotFocusCard}>
              <View style={styles.slotFocusHeader}>
                <View style={styles.slotFocusTitleGroup}>
                  <View style={styles.timingPill}>
                    <ClockIcon size={12} color={isDarkMode ? '#6EE7B7' : Colors.primaryDark} />
                    <Text style={styles.timingPillText}>
                      {getSlotTimingBadge(highlightedSlot.time, now)} • {highlightedSlot.time}
                    </Text>
                  </View>
                  <Text style={styles.slotFocusLabel}>{highlightedSlot.label}</Text>
                </View>

                <View style={styles.kcalChip}>
                  <Text style={styles.kcalChipValue}>{Math.round(highlightedSlot.targetKcal)}</Text>
                  <Text style={styles.kcalChipUnit}>kcal</Text>
                </View>
              </View>

              {/* Macro quick glance */}
              <View style={styles.macroPillRow}>
                <View style={styles.macroPill}>
                  <View style={[styles.macroDot, { backgroundColor: Colors.protein }]} />
                  <Text style={styles.macroPillText}>P {Math.round(highlightedSlot.proteinG)}g</Text>
                </View>
                <View style={styles.macroPill}>
                  <View style={[styles.macroDot, { backgroundColor: Colors.carbs }]} />
                  <Text style={styles.macroPillText}>K {Math.round(highlightedSlot.carbsG)}g</Text>
                </View>
                <View style={styles.macroPill}>
                  <View style={[styles.macroDot, { backgroundColor: Colors.fat }]} />
                  <Text style={styles.macroPillText}>Y {Math.round(highlightedSlot.fatG)}g</Text>
                </View>
              </View>

              {/* Turkish Food Instructions */}
              <View style={styles.instructionsList}>
                {highlightedSlot.instructions.map((line, index) => (
                  <View key={`${highlightedSlot.slotId}-ins-${index}`} style={styles.instructionRow}>
                    <View style={styles.instructionBullet} />
                    <Text style={styles.instructionText}>{line}</Text>
                  </View>
                ))}
              </View>

              {/* Instant Action Buttons: Yedim + Değiştir */}
              <View style={styles.slotActionsRow}>
                <TouchableOpacity
                  style={styles.eatButton}
                  onPress={() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    onMarkEaten(highlightedSlot.slotId);
                  }}
                  activeOpacity={0.85}
                >
                  <AppIcon name="check" size={16} color={theme.textInverse} strokeWidth={2.5} />
                  <Text style={styles.eatButtonText}>Yedim</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.swapButton,
                    isRegeneratingHighlighted && styles.swapButtonDisabled,
                  ]}
                  onPress={() => {
                    if (isRegeneratingHighlighted) return;
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onRegenerateSlot(highlightedSlot.slotId);
                  }}
                  disabled={isRegeneratingHighlighted}
                  activeOpacity={0.8}
                >
                  {isRegeneratingHighlighted ? (
                    <ActivityIndicator size="small" color={theme.textSecondary} />
                  ) : (
                    <RefreshIcon size={15} color={theme.textSecondary} />
                  )}
                  <Text style={styles.swapButtonText}>
                    {isRegeneratingHighlighted ? 'Değiştiriliyor...' : 'Değiştir'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    heroCard: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.lg,
      marginBottom: Spacing.md,
      borderWidth: 1,
      borderColor: isDarkMode ? '#1F3A34' : '#D1FAE5',
      ...Shadows.card,
    },
    eyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: Spacing.xs + 2,
      marginBottom: Spacing.xs + 2,
    },
    eyebrowBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
    },
    eyebrowText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    aiBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.surfaceSubtle,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.border,
    },
    aiBadgeText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: theme.textSecondary,
    },
    planTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: Spacing.sm,
    },
    planTitleCol: {
      flex: 1,
    },
    planTitle: {
      ...Typography.h2,
      fontSize: 19,
      color: theme.textPrimary,
    },
    planMetaRow: {
      marginTop: 2,
    },
    planMeta: {
      ...Typography.caption,
      fontSize: 12,
      color: theme.textMuted,
    },
    profileBadgePill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      marginTop: 6,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0',
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
    },
    profileBadgeText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    collapseTogglePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      flexShrink: 0,
    },
    collapseToggleText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    planSummaryText: {
      ...Typography.caption,
      fontSize: 12,
      lineHeight: 18,
      color: theme.textSecondary,
      marginBottom: Spacing.md,
    },
    refreshingBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      marginTop: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryMuted,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : Colors.primaryLight,
    },
    refreshingTextCol: {
      flex: 1,
    },
    refreshingTitle: {
      ...Typography.captionBold,
      fontSize: 12,
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    refreshingSub: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textSecondary,
      marginTop: 2,
    },
    stepsProgressRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      marginBottom: Spacing.sm,
    },
    stepPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 4,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    stepPillActive: {
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : Colors.primaryMuted,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.4)' : Colors.primaryLight,
    },
    stepDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    stepPillText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: theme.textMuted,
    },
    stepPillTextActive: {
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
      fontWeight: '700',
    },
    tipBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0',
      borderRadius: BorderRadius.lg,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      marginBottom: Spacing.md,
    },
    tipBannerIcon: {
      width: 24,
      height: 24,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.2)' : '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
      flexShrink: 0,
    },
    tipBannerTextCol: {
      flex: 1,
    },
    tipBannerLabel: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    tipBannerText: {
      ...Typography.caption,
      fontSize: 12,
      lineHeight: 17,
      color: theme.textSecondary,
      marginTop: 2,
    },
    progressBarWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      marginTop: Spacing.md,
      marginBottom: Spacing.md,
    },
    progressBarWrapCollapsed: {
      marginTop: Spacing.sm + 2,
      marginBottom: 0,
    },
    progressTrack: {
      flex: 1,
      height: 6,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.full,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: theme.primary,
      borderRadius: BorderRadius.full,
    },
    progressLabel: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
      minWidth: 32,
      textAlign: 'right',
    },
    slotFocusCard: {
      backgroundColor: isDarkMode ? '#0F172A' : '#F8FAFC',
      borderRadius: BorderRadius.lg,
      padding: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
    },
    slotFocusHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: Spacing.sm,
    },
    slotFocusTitleGroup: {
      flex: 1,
      marginRight: Spacing.sm,
    },
    timingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      marginBottom: 5,
    },
    timingPillText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    slotFocusLabel: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    kcalChip: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: BorderRadius.md,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 5,
    },
    kcalChipValue: {
      ...Typography.bodyBold,
      fontSize: 15,
      color: theme.textPrimary,
      lineHeight: 18,
    },
    kcalChipUnit: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textMuted,
    },
    macroPillRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
      marginBottom: Spacing.sm + 2,
    },
    macroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.surface,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: theme.border,
    },
    macroDot: {
      width: 6,
      height: 6,
      borderRadius: BorderRadius.full,
    },
    macroPillText: {
      ...Typography.tiny,
      fontWeight: '600',
      color: theme.textSecondary,
    },
    instructionsList: {
      gap: 6,
      marginBottom: Spacing.md,
    },
    instructionRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
    },
    instructionBullet: {
      width: 6,
      height: 6,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.primary,
      marginTop: 7,
      flexShrink: 0,
    },
    instructionText: {
      ...Typography.body,
      fontSize: 14,
      lineHeight: 20,
      color: theme.textPrimary,
      flex: 1,
    },
    slotActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    eatButton: {
      flex: 1.3,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: theme.primary,
      paddingVertical: Spacing.sm + 2,
      borderRadius: BorderRadius.lg,
      ...Shadows.glow,
    },
    eatButtonText: {
      ...Typography.bodyBold,
      fontSize: 14,
      color: theme.textInverse,
    },
    swapButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.borderDark,
      paddingVertical: Spacing.sm + 2,
      borderRadius: BorderRadius.lg,
    },
    swapButtonDisabled: {
      opacity: 0.65,
    },
    swapButtonText: {
      ...Typography.captionBold,
      color: theme.textSecondary,
    },
    completedBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
      borderWidth: 1,
      borderColor: isDarkMode ? '#047857' : '#A7F3D0',
      borderRadius: BorderRadius.lg,
      padding: Spacing.md,
    },
    completedIconCircle: {
      width: 40,
      height: 40,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    completedTextCol: {
      flex: 1,
    },
    completedTitle: {
      ...Typography.bodyBold,
      fontSize: 14,
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    completedDesc: {
      ...Typography.caption,
      fontSize: 12,
      color: theme.textSecondary,
      marginTop: 2,
    },
    loadingHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      marginBottom: Spacing.md,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingTitleGroup: {
      flex: 1,
    },
    loadingTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    loadingSub: {
      ...Typography.caption,
      color: theme.textMuted,
      marginTop: 2,
    },
    skeletonBox: {
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    skeletonLine: {
      height: 12,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.border,
    },
    emptyTitle: {
      ...Typography.h2,
      color: theme.textPrimary,
      marginTop: Spacing.xs,
    },
    emptyDesc: {
      ...Typography.caption,
      color: theme.textMuted,
      marginTop: Spacing.xs,
      marginBottom: Spacing.md,
      lineHeight: 19,
    },
    ctaButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.sm,
      backgroundColor: theme.primary,
      paddingVertical: Spacing.md,
      borderRadius: BorderRadius.lg,
      ...Shadows.glow,
    },
    ctaButtonDisabled: {
      opacity: 0.6,
    },
    ctaButtonText: {
      ...Typography.bodyBold,
      color: theme.textInverse,
    },
  });
