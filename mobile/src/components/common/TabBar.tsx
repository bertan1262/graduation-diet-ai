import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Platform } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { useDietStore } from '../../store/useDietStore';
import { AppIcon, AppIconName } from './AppIcon';

export type TabKey = 'dashboard' | 'plan' | 'camera' | 'chat' | 'profile';

interface TabItem {
  key: TabKey;
  label: string;
  icon: AppIconName;
  isSpecialAction?: boolean;
}

const TABS: TabItem[] = [
  { key: 'dashboard', label: 'Özet', icon: 'dashboard' },
  { key: 'plan', label: 'Plan', icon: 'plan' },
  { key: 'camera', label: 'Kamera', icon: 'camera', isSpecialAction: true },
  { key: 'chat', label: 'Danışman', icon: 'chat' },
  { key: 'profile', label: 'Profil', icon: 'profile' },
];

interface TabBarProps {
  activeTab: TabKey;
  onTabChange: (tab: TabKey) => void;
}

export const TabBar: React.FC<TabBarProps> = ({ activeTab, onTabChange }) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const theme = getThemeColors(isDarkMode);
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, Platform.OS === 'ios' ? Spacing.sm : Spacing.xs);

  const handlePress = (tabKey: TabKey) => {
    if (tabKey !== activeTab) {
      if (tabKey === 'camera') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    }
    onTabChange(tabKey);
  };

  return (
    <View
      style={[
        styles.container,
        {
          borderTopColor: theme.tabBarBorder,
          paddingBottom: bottomPadding,
        },
      ]}
    >
      {/* Blurred Translucent Background Layer (Dark Mode) / Solid Crisp White (Light Mode) */}
      <View
        style={[
          StyleSheet.absoluteFill,
          styles.backgroundFill,
          {
            backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.78)' : '#FFFFFF',
          },
        ]}
        pointerEvents="none"
      >
        {isDarkMode && (
          <BlurView
            intensity={Platform.OS === 'ios' ? 70 : 100}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        )}
      </View>
      {TABS.map((tab) => {
        const isActive = activeTab === tab.key;

        // Elevated centerpiece camera button
        if (tab.isSpecialAction) {
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.specialButtonWrapper}
              onPress={() => handlePress(tab.key)}
              activeOpacity={0.85}
              hitSlop={{ top: 16, bottom: 8, left: 16, right: 16 }}
            >
              <View
                style={[
                  styles.specialButton,
                  { borderColor: theme.surface, backgroundColor: theme.primary },
                  isActive && { backgroundColor: theme.primaryDark, transform: [{ scale: 1.05 }] },
                ]}
              >
                <AppIcon name={tab.icon} size={24} color="#FFFFFF" strokeWidth={2.1} />
              </View>
              <Text
                style={[
                  styles.specialLabel,
                  { color: isActive ? theme.primary : theme.tabInactive },
                  isActive && { fontWeight: '700' },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        }

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabItem}
            onPress={() => handlePress(tab.key)}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.iconWrapper,
                isActive && { backgroundColor: theme.primaryMuted },
              ]}
            >
              <AppIcon
                name={tab.icon}
                size={21}
                color={
                  isActive
                    ? isDarkMode
                      ? theme.primary
                      : Colors.primaryDark
                    : theme.tabInactive
                }
                strokeWidth={isActive ? 2.3 : 1.9}
              />
            </View>
            <Text
              style={[
                styles.tabLabel,
                { color: isActive ? (isDarkMode ? theme.primary : Colors.primaryDark) : theme.tabInactive },
                isActive && { fontWeight: '700' },
              ]}
            >
              {tab.label}
            </Text>
            {isActive && <View style={[styles.activeDot, { backgroundColor: theme.primary }]} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderTopWidth: 1,
    overflow: 'visible',
    paddingTop: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? Spacing.xl : Spacing.sm,
    alignItems: 'center',
    justifyContent: 'space-around',
    ...Shadows.floating,
  },
  backgroundFill: {
    overflow: 'hidden',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xs,
  },
  iconWrapper: {
    padding: Spacing.xs,
    borderRadius: BorderRadius.md,
  },
  tabIcon: {
    fontSize: 22,
  },
  tabLabel: {
    ...Typography.tiny,
    marginTop: 2,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: BorderRadius.full,
    marginTop: 3,
  },
  specialButtonWrapper: {
    flex: 1,
    alignItems: 'center',
    marginTop: -20, // Floating center camera button
  },
  specialButton: {
    width: 54,
    height: 54,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    ...Shadows.floating,
  },
  specialIcon: {
    fontSize: 24,
  },
  specialLabel: {
    ...Typography.tiny,
    marginTop: 4,
  },
});
