import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ActivityIndicator } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import {
  ChatMessage,
  SuggestedMealAction,
  MealType,
  PlanSwapAction,
  DietPlanSlotId,
} from '../../types';
import { useDietStore } from '../../store/useDietStore';
import { DIET_PLAN_SLOTS_META } from '../../utils/dietPlanEngine';
import { AppIcon } from '../common/AppIcon';

interface ChatBubbleProps {
  message: ChatMessage;
  onAddSuggestedMeal?: (meal: SuggestedMealAction, messageId: string) => void;
  onApplyPlanSwap?: (swap: PlanSwapAction, messageId: string) => Promise<boolean> | boolean | void;
}

const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'Kahvaltı',
  lunch: 'Öğle',
  dinner: 'Akşam',
  snack: 'Ara Öğün',
};

const SLOT_LABEL_MAP: Record<DietPlanSlotId, string> = DIET_PLAN_SLOTS_META.reduce(
  (acc, item) => {
    acc[item.slotId] = item.label;
    return acc;
  },
  {} as Record<DietPlanSlotId, string>
);

const renderInlineBold = (
  text: string,
  boldStyle: object,
  keyPrefix: string
) => {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, partIdx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={`${keyPrefix}-${partIdx}`} style={boldStyle}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return part;
  });
};

/**
 * Lightweight inline markdown renderer supporting:
 * - **bold** inline spans
 * - ### Headings (# / ## / ###)
 * - Bullet lists (• item, - item, * item)
 * - Numbered lists (1. item)
 * Avoids heavy 3rd-party dependencies while preserving React 19 fast rendering.
 */
const renderFormattedText = (
  content: string,
  baseStyle: object,
  boldStyle: object,
  headingStyle: object,
  keyPrefix: string
) => {
  const lines = content.split('\n');

  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();

    if (!trimmed) {
      return <View key={`${keyPrefix}-empty-${lineIdx}`} style={styles.emptyLineSpacer} />;
    }

    // Heading line (### / ## / #)
    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      return (
        <View
          key={`${keyPrefix}-heading-${lineIdx}`}
          style={[styles.headingLineRow, lineIdx > 0 && styles.headingSpacing]}
        >
          <Text style={headingStyle}>
            {renderInlineBold(headingMatch[1], boldStyle, `${keyPrefix}-h-${lineIdx}`)}
          </Text>
        </View>
      );
    }

    // Numbered list item (e.g. "1. Izgara somon")
    const numberedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numberedMatch) {
      return (
        <View
          key={`${keyPrefix}-num-${lineIdx}`}
          style={[styles.textLineRow, styles.bulletLineRow]}
        >
          <Text style={[baseStyle, styles.listMarker]}>{numberedMatch[1]}.</Text>
          <Text style={[baseStyle, styles.bulletContent]}>
            {renderInlineBold(numberedMatch[2], boldStyle, `${keyPrefix}-n-${lineIdx}`)}
          </Text>
        </View>
      );
    }

    // Bullet item (•, -, or "* " without matching "**bold**")
    const isBullet =
      trimmed.startsWith('•') ||
      /^-\s+/.test(trimmed) ||
      /^\*\s+/.test(trimmed);
    const lineText = isBullet ? trimmed.replace(/^(?:•|-|\*)\s*/, '') : line;

    return (
      <View
        key={`${keyPrefix}-line-${lineIdx}`}
        style={[
          styles.textLineRow,
          isBullet && styles.bulletLineRow,
          lineIdx > 0 && !isBullet && styles.paragraphSpacing,
        ]}
      >
        {isBullet && <Text style={[baseStyle, styles.bulletDot]}>•</Text>}
        <Text style={[baseStyle, isBullet && styles.bulletContent]}>
          {renderInlineBold(lineText, boldStyle, `${keyPrefix}-${lineIdx}`)}
        </Text>
      </View>
    );
  });
};

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  message,
  onAddSuggestedMeal,
  onApplyPlanSwap,
}) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const theme = getThemeColors(isDarkMode);
  const isUser = message.sender === 'user';
  const [isApplyingSwap, setIsApplyingSwap] = useState(false);

  const isMealAdded = Boolean(message.suggestedMealAdded);
  const isSwapApplied = Boolean(message.planSwapApplied);

  const baseTextStyle = isUser
    ? styles.messageTextUser
    : [styles.messageTextAssistant, { color: theme.textPrimary }];

  const boldTextStyle = isUser
    ? styles.messageTextUserBold
    : [styles.messageTextAssistantBold, { color: isDarkMode ? '#6EE7B7' : Colors.primaryDark }];

  const headingTextStyle = isUser
    ? styles.headingTextUser
    : [styles.headingTextAssistant, { color: theme.textPrimary }];

  const handleAddMealPress = () => {
    if (!message.suggestedMeal || isMealAdded) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onAddSuggestedMeal?.(message.suggestedMeal, message.id);
  };

  const handleApplySwapPress = async () => {
    if (!message.planSwap || isSwapApplied || isApplyingSwap) return;
    setIsApplyingSwap(true);
    try {
      const result = await onApplyPlanSwap?.(message.planSwap, message.id);
      if (result !== false) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } finally {
      setIsApplyingSwap(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        isUser ? styles.containerUser : styles.containerAssistant,
      ]}
    >
      {/* Assistant Header with AI Avatar */}
      {!isUser && (
        <View style={styles.assistantHeader}>
          <View
            style={[
              styles.avatarCircle,
              {
                backgroundColor: isDarkMode ? '#1E293B' : Colors.primaryMuted,
                borderColor: isDarkMode ? '#334155' : Colors.primaryLight,
              },
            ]}
          >
            <AppIcon name="sparkles" size={13} color={theme.primary} strokeWidth={2.2} />
          </View>
          <Text style={[styles.assistantName, { color: theme.textSecondary }]}>
            DietAI Diyetisyeni
          </Text>
          <View style={styles.verifiedDot} />
        </View>
      )}

      {/* Bubble Body */}
      <View
        style={[
          styles.bubble,
          isUser
            ? styles.bubbleUser
            : [
                styles.bubbleAssistant,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ],
        ]}
      >
        <View style={styles.contentWrapper}>
          {renderFormattedText(
            message.content,
            baseTextStyle,
            boldTextStyle,
            headingTextStyle,
            message.id
          )}
        </View>

        {/* Timestamp */}
        <Text
          style={[
            styles.timestampText,
            isUser ? styles.timestampUser : styles.timestampAssistant,
          ]}
        >
          {message.timestamp}
        </Text>
      </View>

      {/* Optional Interactive Suggested Meal Action Card */}
      {!isUser && message.suggestedMeal && (
        <View
          style={[
            styles.suggestedMealCard,
            {
              backgroundColor: theme.surface,
              borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.4)' : Colors.primaryLight,
            },
          ]}
        >
          <View style={styles.suggestedMealTopRow}>
            <View style={styles.suggestedMealTitleCol}>
              <View style={styles.suggestedMealMetaRow}>
                <View
                  style={[
                    styles.suggestedMealTypePill,
                    { backgroundColor: theme.primaryMuted },
                  ]}
                >
                  <Text
                    style={[
                      styles.suggestedMealTypeText,
                      { color: isDarkMode ? theme.primary : Colors.primaryDark },
                    ]}
                  >
                    {MEAL_TYPE_LABELS[message.suggestedMeal.mealType] || 'Öneri'}
                  </Text>
                </View>
                <Text style={[styles.suggestedMealGrams, { color: theme.textMuted }]}>
                  {Math.round(message.suggestedMeal.portionGrams)} g
                </Text>
              </View>
              <Text
                style={[styles.suggestedMealName, { color: theme.textPrimary }]}
                numberOfLines={2}
              >
                {message.suggestedMeal.name}
              </Text>
            </View>

            <View
              style={[
                styles.suggestedMealKcalBadge,
                {
                  backgroundColor: isDarkMode
                    ? 'rgba(245, 158, 11, 0.18)'
                    : Colors.caloriesLight,
                },
              ]}
            >
              <Text style={[styles.suggestedMealKcalValue, { color: theme.calories }]}>
                {Math.round(message.suggestedMeal.calories)}
              </Text>
              <Text style={[styles.suggestedMealKcalUnit, { color: theme.calories }]}>
                kcal
              </Text>
            </View>
          </View>

          <View style={styles.suggestedMealMacroRow}>
            <Text style={[styles.suggestedMealMacroPill, { color: theme.protein }]}>
              P: {message.suggestedMeal.proteinGrams}g
            </Text>
            <Text style={[styles.suggestedMealMacroDot, { color: theme.textMuted }]}>•</Text>
            <Text style={[styles.suggestedMealMacroPill, { color: theme.calories }]}>
              K: {message.suggestedMeal.carbsGrams}g
            </Text>
            <Text style={[styles.suggestedMealMacroDot, { color: theme.textMuted }]}>•</Text>
            <Text style={[styles.suggestedMealMacroPill, { color: theme.fat }]}>
              Y: {message.suggestedMeal.fatGrams}g
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.suggestedMealButton,
              {
                backgroundColor: isMealAdded ? Colors.primaryDark : Colors.primary,
              },
            ]}
            onPress={handleAddMealPress}
            disabled={isMealAdded}
            activeOpacity={0.85}
          >
            <AppIcon
              name={isMealAdded ? 'check' : 'plus'}
              size={14}
              color="#FFFFFF"
              strokeWidth={2.5}
            />
            <Text style={styles.suggestedMealButtonText}>
              {isMealAdded ? 'Günlüğe Eklendi' : 'Günlüğe Ekle'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Optional Interactive Plan Swap Action Card */}
      {!isUser && message.planSwap && message.planSwap.instructions.length > 0 && (
        <View
          style={[
            styles.planSwapCard,
            {
              backgroundColor: theme.surface,
              borderColor: isDarkMode ? 'rgba(59, 130, 246, 0.45)' : '#BFDBFE',
            },
          ]}
        >
          <View style={styles.planSwapHeaderRow}>
            <View style={styles.planSwapTitleGroup}>
              <View
                style={[
                  styles.planSwapIconBadge,
                  { backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.18)' : '#EFF6FF' },
                ]}
              >
                <AppIcon
                  name="refresh"
                  size={13}
                  color={isDarkMode ? '#93C5FD' : '#2563EB'}
                  strokeWidth={2.2}
                />
              </View>
              <Text style={[styles.planSwapTitle, { color: theme.textPrimary }]}>
                Plan Öğünü Değişikliği
              </Text>
            </View>
            <View
              style={[
                styles.planSwapSlotPill,
                { backgroundColor: isDarkMode ? '#1E293B' : '#EFF6FF' },
              ]}
            >
              <Text
                style={[
                  styles.planSwapSlotText,
                  { color: isDarkMode ? '#93C5FD' : '#1D4ED8' },
                ]}
              >
                {SLOT_LABEL_MAP[message.planSwap.slotId] || message.planSwap.slotId}
              </Text>
            </View>
          </View>

          <View style={styles.planSwapInstructions}>
            {message.planSwap.instructions.map((line, idx) => (
              <View key={`${message.id}-swap-${idx}`} style={styles.planSwapBulletRow}>
                <Text style={[styles.planSwapBulletDot, { color: theme.primary }]}>•</Text>
                <Text style={[styles.planSwapBulletText, { color: theme.textPrimary }]}>
                  {line}
                </Text>
              </View>
            ))}
          </View>

          {Boolean(message.planSwap.reason) && (
            <View
              style={[
                styles.planSwapReasonRow,
                { backgroundColor: isDarkMode ? '#0F172A' : '#F8FAFC' },
              ]}
            >
              <AppIcon
                name="info"
                size={12}
                color={theme.textMuted}
                strokeWidth={2.1}
              />
              <Text style={[styles.planSwapReasonText, { color: theme.textSecondary }]}>
                {message.planSwap.reason}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.planSwapButton,
              {
                backgroundColor: isSwapApplied
                  ? Colors.primaryDark
                  : isDarkMode
                  ? '#2563EB'
                  : '#1D4ED8',
              },
              isApplyingSwap && styles.planSwapButtonLoading,
            ]}
            onPress={handleApplySwapPress}
            disabled={isSwapApplied || isApplyingSwap}
            activeOpacity={0.85}
          >
            {isApplyingSwap ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon
                name={isSwapApplied ? 'check' : 'plan'}
                size={14}
                color="#FFFFFF"
                strokeWidth={2.4}
              />
            )}
            <Text style={styles.planSwapButtonText}>
              {isSwapApplied ? 'Plana Uygulandı ✓' : 'Plana Uygula'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Optional Medical Safety Warning Card */}
      {message.isMedicalWarning && (
        <View
          style={[
            styles.medicalWarningCard,
            {
              backgroundColor: isDarkMode ? '#3F1212' : '#FEF2F2',
              borderColor: isDarkMode ? '#7F1D1D' : '#FECACA',
            },
          ]}
        >
          <View style={styles.medicalWarningIconWrap}>
            <AppIcon
              name="alert"
              size={14}
              color={isDarkMode ? '#FCA5A5' : '#DC2626'}
              strokeWidth={2.2}
            />
          </View>
          <Text
            style={[
              styles.medicalWarningText,
              { color: isDarkMode ? '#FCA5A5' : '#991B1B' },
            ]}
          >
            Bu tavsiye genel beslenme rehberidir. Kronik rahatsızlıklarınız veya ilaç tedaviniz için lütfen hekiminize danışın.
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: Spacing.xs + 2,
    maxWidth: '86%',
  },
  containerUser: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  containerAssistant: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  assistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    marginLeft: Spacing.xs,
  },
  avatarCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  avatarEmoji: {
    fontSize: 13,
  },
  assistantName: {
    ...Typography.tiny,
    fontWeight: '700',
  },
  verifiedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.primary,
    marginLeft: 4,
  },
  bubble: {
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: Spacing.md - 2,
    borderRadius: BorderRadius.xl,
    ...Shadows.subtle,
  },
  bubbleUser: {
    backgroundColor: Colors.primary,
    borderTopRightRadius: BorderRadius.xs,
    borderBottomRightRadius: BorderRadius.xl,
    borderBottomLeftRadius: BorderRadius.xl,
    borderTopLeftRadius: BorderRadius.xl,
  },
  bubbleAssistant: {
    borderTopLeftRadius: BorderRadius.xs,
    borderBottomLeftRadius: BorderRadius.xl,
    borderBottomRightRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    borderWidth: 1,
  },
  contentWrapper: {
    flexDirection: 'column',
  },
  emptyLineSpacer: {
    height: 6,
  },
  headingLineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  headingSpacing: {
    marginTop: 8,
    marginBottom: 2,
  },
  headingTextUser: {
    ...Typography.bodyBold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  headingTextAssistant: {
    ...Typography.bodyBold,
    fontSize: 15,
    fontWeight: '700',
  },
  listMarker: {
    marginRight: 6,
    fontWeight: '700',
    minWidth: 18,
  },
  textLineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  bulletLineRow: {
    flexDirection: 'row',
    paddingLeft: Spacing.xs,
    marginVertical: 2,
  },
  bulletDot: {
    marginRight: 6,
    fontWeight: '700',
  },
  bulletContent: {
    flex: 1,
  },
  paragraphSpacing: {
    marginTop: 4,
  },
  messageTextUser: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: '#FFFFFF',
    fontWeight: '400',
  },
  messageTextUserBold: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  messageTextAssistant: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
  },
  messageTextAssistantBold: {
    fontWeight: '700',
  },
  timestampText: {
    ...Typography.tiny,
    fontSize: 10,
    marginTop: 4,
  },
  timestampUser: {
    color: 'rgba(255, 255, 255, 0.75)',
    textAlign: 'right',
  },
  timestampAssistant: {
    color: Colors.textMuted,
    textAlign: 'left',
  },
  suggestedMealCard: {
    marginTop: Spacing.xs + 2,
    marginLeft: Spacing.xs,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    width: '100%',
    ...Shadows.soft,
  },
  suggestedMealTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  suggestedMealTitleCol: {
    flex: 1,
  },
  suggestedMealMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    marginBottom: 4,
  },
  suggestedMealTypePill: {
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  suggestedMealTypeText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '700',
  },
  suggestedMealGrams: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '600',
  },
  suggestedMealName: {
    ...Typography.bodyBold,
    fontSize: 14,
  },
  suggestedMealKcalBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    minWidth: 54,
  },
  suggestedMealKcalValue: {
    ...Typography.bodyBold,
    fontSize: 14,
    lineHeight: 16,
  },
  suggestedMealKcalUnit: {
    ...Typography.tiny,
    fontSize: 9,
    fontWeight: '700',
  },
  suggestedMealMacroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    marginTop: Spacing.xs + 2,
    marginBottom: Spacing.sm,
  },
  suggestedMealMacroPill: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '700',
  },
  suggestedMealMacroDot: {
    ...Typography.tiny,
    fontSize: 10,
  },
  suggestedMealButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  suggestedMealButtonText: {
    ...Typography.captionBold,
    color: '#FFFFFF',
    fontSize: 13,
  },
  planSwapCard: {
    marginTop: Spacing.xs + 2,
    marginLeft: Spacing.xs,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    width: '100%',
    ...Shadows.soft,
  },
  planSwapHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  planSwapTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  planSwapIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planSwapTitle: {
    ...Typography.captionBold,
    fontSize: 13,
    fontWeight: '700',
  },
  planSwapSlotPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  planSwapSlotText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '700',
  },
  planSwapInstructions: {
    gap: 4,
    marginBottom: Spacing.sm,
  },
  planSwapBulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 2,
  },
  planSwapBulletDot: {
    marginRight: 6,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  planSwapBulletText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19,
    flex: 1,
  },
  planSwapReasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.sm,
  },
  planSwapReasonText: {
    ...Typography.tiny,
    fontSize: 11,
    flex: 1,
    lineHeight: 15,
  },
  planSwapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  planSwapButtonLoading: {
    opacity: 0.8,
  },
  planSwapButtonText: {
    ...Typography.captionBold,
    color: '#FFFFFF',
    fontSize: 13,
  },
  medicalWarningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    marginTop: 6,
    marginLeft: Spacing.xs,
  },
  medicalWarningIconWrap: {
    marginRight: 6,
  },
  medicalWarningText: {
    ...Typography.tiny,
    fontSize: 10,
    flex: 1,
    lineHeight: 14,
  },
});
