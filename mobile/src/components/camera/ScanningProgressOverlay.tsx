import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Colors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { AppIcon } from '../common/AppIcon';

export interface ScanningProgressOverlayProps {
  visible: boolean;
  /** Optional externally controlled active step (0, 1, or 2). Auto-advances if omitted. */
  activeStep?: number;
}

const PROGRESS_STEPS = [
  '1. Fotoğraf gönderiliyor…',
  '2. Yemek ve içerikler tanınıyor…',
  '3. Kalori ve makrolar hesaplanıyor…',
];

export const ScanningProgressOverlay: React.FC<ScanningProgressOverlayProps> = ({
  visible,
  activeStep,
}) => {
  const [autoStep, setAutoStep] = useState(0);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [pulseAnim] = useState(() => new Animated.Value(0.95));

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setAutoStep(0);
  }

  const currentStep =
    activeStep !== undefined ? Math.max(0, Math.min(2, activeStep)) : autoStep;

  useEffect(() => {
    if (!visible) return;

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.06,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.95,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    if (activeStep !== undefined) {
      return () => {
        pulseLoop.stop();
      };
    }

    const t1 = setTimeout(() => setAutoStep(1), 950);
    const t2 = setTimeout(() => setAutoStep(2), 2100);

    return () => {
      pulseLoop.stop();
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [visible, activeStep, pulseAnim]);

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="auto">
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Animated.View style={[styles.iconCircle, { transform: [{ scale: pulseAnim }] }]}>
            <AppIcon name="sparkles" size={20} color={Colors.primary} strokeWidth={2.2} />
          </Animated.View>
          <View style={styles.headerTextCol}>
            <Text style={styles.title}>Yapay Zekâ Tabağı İnceliyor</Text>
            <Text style={styles.subtitle}>Adım {currentStep + 1} / {PROGRESS_STEPS.length}</Text>
          </View>
        </View>

        <View style={styles.stepsList}>
          {PROGRESS_STEPS.map((label, idx) => {
            const isCompleted = idx < currentStep;
            const isActive = idx === currentStep;
            return (
              <View
                key={label}
                style={[
                  styles.stepRow,
                  isActive && styles.stepRowActive,
                  isCompleted && styles.stepRowDone,
                ]}
              >
                <View
                  style={[
                    styles.stepIndicator,
                    isCompleted && styles.stepIndicatorDone,
                    isActive && styles.stepIndicatorActive,
                  ]}
                >
                  {isCompleted ? (
                    <AppIcon name="check" size={12} color="#FFFFFF" strokeWidth={2.6} />
                  ) : isActive ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.stepNum}>{idx + 1}</Text>
                  )}
                </View>

                <Text
                  style={[
                    styles.stepText,
                    isActive && styles.stepTextActive,
                    isCompleted && styles.stepTextDone,
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 15, 25, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    zIndex: 40,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderRadius: BorderRadius.xxl,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    ...Shadows.floating,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  headerTextCol: {
    flex: 1,
  },
  title: {
    ...Typography.bodyBold,
    color: '#FFFFFF',
    fontSize: 15,
  },
  subtitle: {
    ...Typography.tiny,
    color: '#6EE7B7',
    marginTop: 2,
    fontWeight: '600',
  },
  stepsList: {
    gap: Spacing.sm,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(51, 65, 85, 0.6)',
  },
  stepRowActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: Colors.primary,
  },
  stepRowDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  stepIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(71, 85, 105, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm + 2,
  },
  stepIndicatorActive: {
    backgroundColor: Colors.primary,
  },
  stepIndicatorDone: {
    backgroundColor: Colors.primaryDark,
  },
  stepNum: {
    ...Typography.tiny,
    color: '#CBD5E1',
    fontWeight: '700',
  },
  stepText: {
    ...Typography.caption,
    fontSize: 13,
    color: '#94A3B8',
    flex: 1,
  },
  stepTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  stepTextDone: {
    color: '#A7F3D0',
    fontWeight: '600',
  },
});
