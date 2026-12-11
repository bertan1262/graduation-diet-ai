import React, { useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Platform } from 'react-native';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { useDietStore } from '../../store/useDietStore';
import { useLiveToday } from '../../utils/dateUtils';
import { AppIcon } from './AppIcon';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  showAvatar?: boolean;
  onAvatarPress?: () => void;
  onStatusPress?: () => void;
  rightAction?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({
  title = 'DietAI',
  subtitle,
  showAvatar = true,
  onAvatarPress,
  onStatusPress,
  rightAction,
}) => {
  const userName = useDietStore((state) => state.userProfile?.name);
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const toggleDarkMode = useDietStore((state) => state.toggleDarkMode);
  const useMockData = useDietStore((state) => state.useMockData);
  const systemHealth = useDietStore((state) => state.systemHealth);
  const isCheckingHealth = useDietStore((state) => state.isCheckingHealth);
  const theme = getThemeColors(isDarkMode);
  const { formattedHeaderDate } = useLiveToday();

  const statusPill = useMemo(() => {
    if (useMockData) {
      return {
        label: 'Demo',
        dotColor: '#F59E0B',
        bg: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
        border: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
        text: isDarkMode ? '#FCD34D' : '#92400E',
      };
    }
    if (!systemHealth) {
      return {
        label: isCheckingHealth ? 'AI...' : 'AI',
        dotColor: '#F59E0B',
        bg: isDarkMode ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
        border: isDarkMode ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
        text: isDarkMode ? '#FCD34D' : '#92400E',
      };
    }
    if (!systemHealth.reachable) {
      return {
        label: 'Çevrimdışı',
        dotColor: Colors.danger,
        bg: isDarkMode ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
        border: isDarkMode ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
        text: isDarkMode ? '#FCA5A5' : '#B91C1C',
      };
    }
    if (systemHealth.aiServiceReachable && systemHealth.hasLoadedModel) {
      return {
        label: 'AI Hazır',
        dotColor: Colors.primary,
        bg: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
        border: isDarkMode ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
        text: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
      };
    }
    return {
      label: systemHealth.aiMockFallback ? 'AI Mock' : 'Model Yok',
      dotColor: '#F59E0B',
      bg: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      border: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
      text: isDarkMode ? '#FCD34D' : '#92400E',
    };
  }, [useMockData, systemHealth, isCheckingHealth, isDarkMode]);

  const initials =
    (userName || 'Diet AI')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'DA';

  // Format current date in Turkish if no custom subtitle provided
  const formattedDate = subtitle || formattedHeaderDate;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.78)' : '#FFFFFF',
          borderBottomColor: theme.border,
        },
      ]}
    >
      {isDarkMode && (
        <BlurView
          intensity={Platform.OS === 'ios' ? 70 : 100}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.textContainer}>
        <View style={styles.brandRow}>
          <View style={styles.leafIconWrap}>
            <AppIcon name="leaf" size={19} color={theme.primary} strokeWidth={2.2} />
          </View>
          <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
          {formattedDate}
        </Text>
      </View>

      <View style={styles.actionContainer}>
        {rightAction ? (
          rightAction
        ) : (
          <View style={styles.actionsRow}>
            {/* Live Server / Local AI Status Pill */}
            <TouchableOpacity
              style={[
                styles.statusPill,
                {
                  backgroundColor: statusPill.bg,
                  borderColor: statusPill.border,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onStatusPress?.();
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <View style={[styles.statusDot, { backgroundColor: statusPill.dotColor }]} />
              <Text style={[styles.statusPillText, { color: statusPill.text }]} numberOfLines={1}>
                {statusPill.label}
              </Text>
            </TouchableOpacity>

            {/* Quick Dark Mode / Light Mode Switcher */}
            <TouchableOpacity
              style={[
                styles.themeToggleBtn,
                { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                toggleDarkMode();
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon
                name={isDarkMode ? 'sun' : 'moon'}
                size={18}
                color={isDarkMode ? '#FCD34D' : theme.textSecondary}
                strokeWidth={2.1}
              />
            </TouchableOpacity>

            {showAvatar && (
              <TouchableOpacity
                style={[
                  styles.avatarButton,
                  { backgroundColor: theme.primaryMuted, borderColor: theme.primary },
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onAvatarPress?.();
                }}
                activeOpacity={0.8}
              >
                <Text style={[styles.avatarText, { color: isDarkMode ? theme.primary : Colors.primaryDark }]}>
                  {initials}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    ...Shadows.soft,
  },
  textContainer: {
    flex: 1,
    minWidth: 0,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  leafIconWrap: {
    marginRight: Spacing.xs + 2,
  },
  title: {
    ...Typography.h2,
    fontSize: 18,
    flexShrink: 1,
  },
  subtitle: {
    ...Typography.caption,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  actionContainer: {
    marginLeft: Spacing.sm,
    flexShrink: 0,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusPillText: {
    ...Typography.tiny,
    fontSize: 10,
    fontWeight: '800',
  },
  themeToggleBtn: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...Typography.captionBold,
  },
});
