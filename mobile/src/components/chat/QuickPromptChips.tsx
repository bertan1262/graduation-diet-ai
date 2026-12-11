import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { getThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { useDietStore } from '../../store/useDietStore';
import { useLiveToday } from '../../utils/dateUtils';
import { AppIcon, AppIconName } from '../common/AppIcon';

export interface PromptItem {
  id: string;
  iconName: AppIconName;
  text: string;
}

const PLAN_PROMPTS: PromptItem[] = [
  { id: 'p1', iconName: 'plan', text: 'Bugünkü planım ne?' },
  { id: 'p2', iconName: 'refresh', text: 'Akşam yemeğimi değiştir' },
  { id: 'p3', iconName: 'check', text: 'Plana ne kadar uydum?' },
];

const MORNING_PROMPTS: PromptItem[] = [
  { id: 'm1', iconName: 'sun', text: 'Kahvaltıda ne önerirsin?' },
  { id: 'm2', iconName: 'flame', text: 'Güne yüksek proteinle başlama fikirleri' },
  { id: 'm3', iconName: 'utensils', text: 'Sabah kahvesi kalorisi ve metabolizma' },
  { id: 'm4', iconName: 'droplet', text: 'Sabah aç karnına ne kadar su içmeliyim?' },
];

const AFTERNOON_PROMPTS: PromptItem[] = [
  { id: 'a1', iconName: 'leaf', text: 'Öğle yemeği için hafif ve tok tutan ne var?' },
  { id: 'a2', iconName: 'target', text: 'Kalan protein hedefimi nasıl tamamlarım?' },
  { id: 'a3', iconName: 'sparkles', text: 'Tatlı krizini nasıl önlerim?' },
  { id: 'a4', iconName: 'dashboard', text: 'Kalan kalori hakkıma göre ara öğün' },
];

const EVENING_PROMPTS: PromptItem[] = [
  { id: 'e1', iconName: 'utensils', text: 'Akşam için hafif ne yiyebilirim?' },
  { id: 'e2', iconName: 'moon', text: 'Gece acıkırsam ne atıştırabilirim?' },
  { id: 'e3', iconName: 'droplet', text: 'Bugünkü su hedefimi tamamlayabildim mi?' },
  { id: 'e4', iconName: 'flame', text: 'Bugünkü kalori ve makro durumum nasıl?' },
];

const ALL_PROMPTS: PromptItem[] = [
  ...PLAN_PROMPTS,
  ...MORNING_PROMPTS,
  ...AFTERNOON_PROMPTS,
  ...EVENING_PROMPTS,
];

interface QuickPromptChipsProps {
  onSelectPrompt: (promptText: string) => void;
  disabled?: boolean;
}

type FilterMode = 'auto' | 'all';

export const QuickPromptChips: React.FC<QuickPromptChipsProps> = ({
  onSelectPrompt,
  disabled = false,
}) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const theme = getThemeColors(isDarkMode);
  const [filterMode, setFilterMode] = useState<FilterMode>('auto');
  const { now } = useLiveToday();

  // Detect time of day
  const timeContext = useMemo((): {
    iconName: AppIconName;
    label: string;
    prompts: PromptItem[];
  } => {
    const hour = now.getHours();
    if (hour >= 5 && hour < 12) {
      return {
        iconName: 'sun',
        label: 'Sabah Önerileri',
        prompts: MORNING_PROMPTS,
      };
    } else if (hour >= 12 && hour < 18) {
      return {
        iconName: 'sun',
        label: 'Gün İçi Rehberi',
        prompts: AFTERNOON_PROMPTS,
      };
    } else {
      return {
        iconName: 'moon',
        label: 'Akşam Rehberi',
        prompts: EVENING_PROMPTS,
      };
    }
  }, [now]);

  const displayedPrompts = useMemo(
    () => (filterMode === 'auto' ? [...PLAN_PROMPTS, ...timeContext.prompts] : ALL_PROMPTS),
    [filterMode, timeContext.prompts]
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          borderTopColor: theme.border,
        },
      ]}
    >
      <ScrollView
        horizontal={true}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Time of Day Badge / Mode Switcher */}
        <TouchableOpacity
          style={[
            styles.timeBadge,
            {
              backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9',
              borderColor: isDarkMode ? '#334155' : '#E2E8F0',
            },
          ]}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setFilterMode((prev) => (prev === 'auto' ? 'all' : 'auto'));
          }}
          activeOpacity={0.7}
        >
          <AppIcon
            name={filterMode === 'auto' ? timeContext.iconName : 'sparkles'}
            size={12}
            color={isDarkMode ? '#94A3B8' : '#64748B'}
            strokeWidth={2.2}
          />
          <Text
            style={[
              styles.timeBadgeText,
              { color: isDarkMode ? '#94A3B8' : '#64748B' },
            ]}
          >
            {filterMode === 'auto' ? timeContext.label : 'Tümü'}
          </Text>
        </TouchableOpacity>

        {/* Suggestion Chips */}
        {displayedPrompts.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[
              styles.chip,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
              disabled && styles.chipDisabled,
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSelectPrompt(item.text);
            }}
            disabled={disabled}
            activeOpacity={0.75}
          >
            <View style={styles.chipIconWrap}>
              <AppIcon name={item.iconName} size={13} color={theme.primary} strokeWidth={2.2} />
            </View>
            <Text
              style={[styles.chipText, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {item.text}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.xs + 2,
    borderTopWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs + 2,
    alignItems: 'center',
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  timeBadgeText: {
    ...Typography.tiny,
    fontSize: 11,
    fontWeight: '700',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipIconWrap: {
    marginRight: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipIcon: {
    fontSize: 13,
    marginRight: 6,
  },
  chipText: {
    ...Typography.tiny,
    fontSize: 12,
    fontWeight: '600',
  },
});
