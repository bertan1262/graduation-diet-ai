import React, { useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { useDietStore } from '../../store/useDietStore';
import { computeClinicalFallback } from '../../services/api';
import { AppIcon } from '../common/AppIcon';

type ClinicalFlagKey =
  | 'hasDiabetes'
  | 'hasCholesterol'
  | 'hasHypertension'
  | 'hasB12Deficiency'
  | 'hasIronDeficiency'
  | 'hasMagnesiumDeficiency';

interface ClinicalRiskPillConfig {
  key: ClinicalFlagKey;
  label: string;
  category: 'risk' | 'deficiency';
  accentColor: string;
  darkAccentColor: string;
  lightBg: string;
  darkBg: string;
}

const CLINICAL_FLAGS: ClinicalRiskPillConfig[] = [
  {
    key: 'hasDiabetes',
    label: 'Diyabet',
    category: 'risk',
    accentColor: '#DC2626',
    darkAccentColor: '#FCA5A5',
    lightBg: '#FEE2E2',
    darkBg: 'rgba(239, 68, 68, 0.22)',
  },
  {
    key: 'hasCholesterol',
    label: 'Kolesterol',
    category: 'risk',
    accentColor: '#B45309',
    darkAccentColor: '#FCD34D',
    lightBg: '#FEF3C7',
    darkBg: 'rgba(245, 158, 11, 0.22)',
  },
  {
    key: 'hasHypertension',
    label: 'Hipertansiyon',
    category: 'risk',
    accentColor: '#7E22CE',
    darkAccentColor: '#D8B4FE',
    lightBg: '#F3E8FF',
    darkBg: 'rgba(168, 85, 247, 0.24)',
  },
  {
    key: 'hasB12Deficiency',
    label: 'B12 Eksikliği',
    category: 'deficiency',
    accentColor: '#1D4ED8',
    darkAccentColor: '#93C5FD',
    lightBg: '#DBEAFE',
    darkBg: 'rgba(59, 130, 246, 0.22)',
  },
  {
    key: 'hasIronDeficiency',
    label: 'Demir Eksikliği',
    category: 'deficiency',
    accentColor: '#BE123C',
    darkAccentColor: '#FDA4AF',
    lightBg: '#FFE4E6',
    darkBg: 'rgba(244, 63, 94, 0.22)',
  },
  {
    key: 'hasMagnesiumDeficiency',
    label: 'Magnezyum Eksikliği',
    category: 'deficiency',
    accentColor: '#0F766E',
    darkAccentColor: '#5EEAD4',
    lightBg: '#CCFBF1',
    darkBg: 'rgba(20, 184, 166, 0.22)',
  },
];

export const ClinicalSummaryCard: React.FC = () => {
  const userProfile = useDietStore((state) => state.userProfile);
  const updateProfile = useDietStore((state) => state.updateProfile);
  const isDarkMode = useDietStore((state) => state.isDarkMode);

  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const clinical = useMemo(() => {
    const computed = computeClinicalFallback({
      weight_kg: userProfile.weightKg || 70,
      height_cm: userProfile.heightCm || 170,
      age: userProfile.age || 25,
      gender: userProfile.gender || 'male',
      does_sports: userProfile.doesSports,
      sports_days_per_week: userProfile.sportsDaysPerWeek,
      activity_level: userProfile.activityLevel,
      goal: userProfile.dietaryGoal,
      calculation_basis: userProfile.calculationBasis || 'current',
      has_diabetes: Boolean(userProfile.hasDiabetes),
      has_cholesterol: Boolean(userProfile.hasCholesterol),
      has_hypertension: Boolean(userProfile.hasHypertension),
      has_b12_deficiency: Boolean(userProfile.hasB12Deficiency),
      has_iron_deficiency: Boolean(userProfile.hasIronDeficiency),
      has_magnesium_deficiency: Boolean(userProfile.hasMagnesiumDeficiency),
    });

    const isObese = computed.bmi >= 30;
    const adjustedWeightKg = isObese
      ? userProfile.adjustedWeightKg ?? computed.adjusted_weight_kg ?? null
      : null;
    const practicalBmr = Math.round(userProfile.practicalBmr ?? computed.practical_bmr ?? 0);
    const practicalTdee = Math.round(userProfile.practicalTdee ?? computed.practical_tdee ?? 0);
    const recommendedWaterMl =
      userProfile.recommendedWaterMl ?? computed.recommended_water_ml ?? 2000;
    const recommendedWaterL = (recommendedWaterMl / 1000).toFixed(2);

    return {
      bmi: computed.bmi,
      isObese,
      idealWeightKg: computed.ideal_weight_kg,
      idealBmiForAge: computed.ideal_bmi_for_age,
      adjustedWeightKg,
      practicalBmr,
      practicalTdee,
      practicalFormula: computed.practical_bmr_formula || '',
      recommendedWaterMl,
      recommendedWaterL,
    };
  }, [userProfile]);

  const activeFlags = CLINICAL_FLAGS.filter((flag) => Boolean(userProfile[flag.key]));

  const toggleFlag = (key: ClinicalFlagKey) => {
    Haptics.selectionAsync().catch(() => {});
    updateProfile({ [key]: !userProfile[key] });
  };

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <AppIcon name="scale" size={16} color={theme.primary} strokeWidth={2.2} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>Klinik Beslenme Özeti</Text>
          <Text style={styles.sectionSub}>
            Pratik BMH, hidrasyon ve klinik risk profili (DietAI klinik motoru)
          </Text>
        </View>
      </View>

      {/* Adjusted Weight Banner (shown when BMI >= 30) */}
      {clinical.isObese && clinical.adjustedWeightKg !== null && (
        <View style={styles.adjustedBanner}>
          <View style={styles.adjustedLeft}>
            <AppIcon name="alert" size={16} color={theme.calories} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={styles.adjustedTitle}>
                Düzeltilmiş Ağırlık (VKİ ≥ 30)
              </Text>
              <Text style={styles.adjustedSub}>
                ((Mevcut − İdeal) × 0.25) + İdeal ({clinical.idealWeightKg} kg)
              </Text>
            </View>
          </View>
          <Text style={styles.adjustedValue}>{clinical.adjustedWeightKg} kg</Text>
        </View>
      )}

      {/* 3-Tile Clinical Metrics Strip */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>Pratik BMH</Text>
          <Text style={styles.metricValue}>{clinical.practicalBmr}</Text>
          <Text style={styles.metricUnit}>kcal / gün</Text>
        </View>

        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>Pratik TDEE</Text>
          <Text style={[styles.metricValue, { color: theme.primary }]}>
            {clinical.practicalTdee}
          </Text>
          <Text style={styles.metricUnit}>kcal / gün</Text>
        </View>

        <View style={styles.metricTile}>
          <View style={styles.waterLabelRow}>
            <AppIcon name="droplet" size={11} color={theme.water} strokeWidth={2.4} />
            <Text style={styles.metricLabel}>Önerilen Su</Text>
          </View>
          <Text style={[styles.metricValue, { color: theme.water }]}>
            {clinical.recommendedWaterL} L
          </Text>
          <Text style={styles.metricUnit}>{clinical.recommendedWaterMl} ml</Text>
        </View>
      </View>

      {Boolean(clinical.practicalFormula) && (
        <Text style={styles.formulaNote}>
          Formül: {clinical.practicalFormula} • Yaşa göre hedef VKİ: {clinical.idealBmiForAge}
        </Text>
      )}

      {/* Clinical Risk & Micronutrient Deficiency Pills */}
      <View style={styles.risksSection}>
        <View style={styles.risksHeaderRow}>
          <Text style={styles.risksTitle}>KLİNİK RİSK & MİKRO BESİN EKSİKLİKLERİ</Text>
          <Text style={styles.risksCount}>
            {activeFlags.length > 0 ? `${activeFlags.length} aktif` : 'Risk yok'}
          </Text>
        </View>

        <View style={styles.pillsWrap}>
          {CLINICAL_FLAGS.map((flag) => {
            const isActive = Boolean(userProfile[flag.key]);
            const resolvedAccent = isDarkMode ? flag.darkAccentColor : flag.accentColor;
            return (
              <TouchableOpacity
                key={flag.key}
                style={[
                  styles.flagPill,
                  isActive
                    ? {
                        backgroundColor: isDarkMode ? flag.darkBg : flag.lightBg,
                        borderColor: resolvedAccent,
                      }
                    : styles.flagPillInactive,
                ]}
                onPress={() => toggleFlag(flag.key)}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.flagDot,
                    { backgroundColor: isActive ? resolvedAccent : theme.borderDark },
                  ]}
                />
                <Text
                  style={[
                    styles.flagPillText,
                    {
                      color: isActive ? resolvedAccent : theme.textMuted,
                      fontWeight: isActive ? '700' : '500',
                    },
                  ]}
                >
                  {flag.label}
                </Text>
                {isActive && (
                  <AppIcon name="check" size={11} color={resolvedAccent} strokeWidth={2.6} />
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderRadius: BorderRadius.xl,
      padding: Spacing.xl,
      borderWidth: 1,
      borderColor: theme.border,
      ...Shadows.card,
      marginBottom: Spacing.lg,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm + 2,
      marginBottom: Spacing.md,
    },
    headerIcon: {
      width: 34,
      height: 34,
      borderRadius: BorderRadius.md,
      backgroundColor: theme.primaryMuted,
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : Colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    sectionSub: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
    },
    adjustedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
      borderRadius: BorderRadius.lg,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      marginBottom: Spacing.md,
      gap: Spacing.sm,
    },
    adjustedLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      flex: 1,
    },
    adjustedTitle: {
      ...Typography.captionBold,
      fontSize: 12,
      color: isDarkMode ? '#FCD34D' : '#92400E',
    },
    adjustedSub: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textMuted,
      marginTop: 1,
    },
    adjustedValue: {
      ...Typography.h3,
      color: theme.calories,
      fontWeight: '700',
    },
    metricsGrid: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginBottom: Spacing.sm,
    },
    metricTile: {
      flex: 1,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      paddingVertical: Spacing.md - 2,
      paddingHorizontal: Spacing.xs + 2,
      alignItems: 'center',
    },
    waterLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    metricLabel: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '600',
      color: theme.textMuted,
    },
    metricValue: {
      ...Typography.h3,
      fontSize: 17,
      color: theme.textPrimary,
      marginTop: 3,
    },
    metricUnit: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textMuted,
      marginTop: 1,
    },
    formulaNote: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
      marginBottom: Spacing.md,
    },
    risksSection: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      paddingTop: Spacing.md,
    },
    risksHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    risksTitle: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.6,
      color: theme.textMuted,
    },
    risksCount: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: theme.primary,
    },
    pillsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs + 2,
    },
    flagPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
    },
    flagPillInactive: {
      backgroundColor: theme.surfaceSubtle,
      borderColor: theme.border,
    },
    flagDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    flagPillText: {
      ...Typography.tiny,
      fontSize: 11,
    },
  });
