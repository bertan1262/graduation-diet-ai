import React, { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { DietaryGoal, PlanIntensity, PlanProteinLevel } from '../../types';
import {
  computeAutoTargetKcal,
  estimatePlanProteinGrams,
  normalizePlanGoal,
} from '../../utils/dietPlanEngine';
import { AppIcon } from '../common/AppIcon';
import { STYLE_NOTE_CHIPS, getClosestCaloriePreset } from './planUtils';

export interface NewPlanSheetProps {
  visible: boolean;
  defaultTargetCalories: number;
  dietaryGoal?: DietaryGoal;
  gender?: 'male' | 'female';
  defaultIntensity?: PlanIntensity;
  defaultProteinLevel?: PlanProteinLevel;
  isGenerating: boolean;
  isDarkMode: boolean;
  onClose: () => void;
  onSubmit: (opts: {
    intensity: PlanIntensity;
    proteinLevel: PlanProteinLevel;
    styleNote?: string;
  }) => Promise<void>;
}

interface IntensityOption {
  value: PlanIntensity;
  title: string;
  subtitle: string;
  deltaLabel: string;
  recommended?: boolean;
}

interface ProteinOption {
  value: PlanProteinLevel;
  title: string;
  subtitle: string;
}

function getIntensityOptions(goal?: DietaryGoal): IntensityOption[] {
  const normalized = normalizePlanGoal(goal);
  if (normalized === 'lose_weight') {
    return [
      {
        value: 'light',
        title: 'Hafif',
        subtitle: 'Yumuşak ve sürdürülebilir tempo',
        deltaLabel: '+150 kcal',
      },
      {
        value: 'moderate',
        title: 'Dengeli',
        subtitle: 'Profil hedefine tam uyumlu denge',
        deltaLabel: 'Profil hedefi',
        recommended: true,
      },
      {
        value: 'aggressive',
        title: 'Yoğun',
        subtitle: 'Daha hızlı kalori açığı odaklı',
        deltaLabel: '-250 kcal',
      },
    ];
  }

  if (normalized === 'gain_muscle') {
    return [
      {
        value: 'light',
        title: 'Hafif',
        subtitle: 'Temiz ve kontrollü hacim artışı',
        deltaLabel: '-100 kcal',
      },
      {
        value: 'moderate',
        title: 'Dengeli',
        subtitle: 'Profil hedefine tam uyumlu artış',
        deltaLabel: 'Profil hedefi',
        recommended: true,
      },
      {
        value: 'aggressive',
        title: 'Yoğun',
        subtitle: 'Yüksek enerji ve güçlü kas artışı',
        deltaLabel: '+250 kcal',
      },
    ];
  }

  return [
    {
      value: 'light',
      title: 'Hafif',
      subtitle: 'Rahat ve esnek günlük koruma',
      deltaLabel: 'Esnek',
    },
    {
      value: 'moderate',
      title: 'Dengeli',
      subtitle: 'Profil hedefine tam uyumlu koruma',
      deltaLabel: 'Profil hedefi',
      recommended: true,
    },
    {
      value: 'aggressive',
      title: 'Yoğun',
      subtitle: 'Daha sıkı porsiyon ve form kontrolü',
      deltaLabel: '-150 kcal',
    },
  ];
}

const PROTEIN_OPTIONS: readonly ProteinOption[] = [
  {
    value: 'standard',
    title: 'Standart',
    subtitle: 'Dengeli günlük klinik dağılım',
  },
  {
    value: 'high',
    title: 'Yüksek Protein',
    subtitle: 'Uzun tokluk ve kas kütlesi koruması',
  },
  {
    value: 'extra_high',
    title: 'Çok Yüksek (Sporcu)',
    subtitle: 'Yoğun antrenman ve kas onarımı',
  },
] as const;

export const NewPlanSheet: React.FC<NewPlanSheetProps> = ({
  visible,
  defaultTargetCalories,
  dietaryGoal = 'maintenance',
  gender,
  defaultIntensity = 'moderate',
  defaultProteinLevel = 'standard',
  isGenerating,
  isDarkMode,
  onClose,
  onSubmit,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const sheetMaxHeight = Math.round(windowHeight * 0.88);
  const sheetBottomPadding = Math.max(insets.bottom, Spacing.md) + Spacing.xs;

  const [intensityOverride, setIntensityOverride] = useState<PlanIntensity | null>(null);
  const [proteinOverride, setProteinOverride] = useState<PlanProteinLevel | null>(null);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');

  const selectedIntensity = intensityOverride ?? defaultIntensity;
  const selectedProteinLevel = proteinOverride ?? defaultProteinLevel;

  const intensityOptions = useMemo(
    () => getIntensityOptions(dietaryGoal),
    [dietaryGoal]
  );

  const autoRawTargetKcal = useMemo(
    () =>
      computeAutoTargetKcal(
        defaultTargetCalories,
        dietaryGoal,
        selectedIntensity,
        gender
      ),
    [defaultTargetCalories, dietaryGoal, selectedIntensity, gender]
  );

  const autoPresetKcal = useMemo(
    () => getClosestCaloriePreset(autoRawTargetKcal),
    [autoRawTargetKcal]
  );

  const estimatedProteinG = useMemo(
    () => estimatePlanProteinGrams(autoPresetKcal, selectedProteinLevel),
    [autoPresetKcal, selectedProteinLevel]
  );

  const proteinEstimatesByLevel = useMemo(
    () => ({
      standard: estimatePlanProteinGrams(autoPresetKcal, 'standard'),
      high: estimatePlanProteinGrams(autoPresetKcal, 'high'),
      extra_high: estimatePlanProteinGrams(autoPresetKcal, 'extra_high'),
    }),
    [autoPresetKcal]
  );

  const resetForm = () => {
    setIntensityOverride(null);
    setProteinOverride(null);
    setSelectedChips([]);
    setCustomNote('');
  };

  const handleRequestClose = () => {
    resetForm();
    onClose();
  };

  const toggleChip = (chip: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((item) => item !== chip) : [...prev, chip]
    );
  };

  const busy = isGenerating;

  const handleGenerate = () => {
    if (busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const parts = [...selectedChips];
    const trimmedCustom = customNote.trim();
    if (trimmedCustom) {
      parts.push(trimmedCustom);
    }
    const combinedNote = parts.join(', ').slice(0, 200).trim();
    const chosenIntensity = selectedIntensity;
    const chosenProtein = selectedProteinLevel;

    resetForm();
    onClose();
    void onSubmit({
      intensity: chosenIntensity,
      proteinLevel: chosenProtein,
      styleNote: combinedNote.length > 0 ? combinedNote : undefined,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalRoot}
      >
        {/* Explicit absolute backdrop (RN 0.88 safe) */}
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={handleRequestClose}
        />

        <View
          style={[
            styles.sheet,
            {
              maxHeight: sheetMaxHeight,
              paddingBottom: sheetBottomPadding,
            },
          ]}
        >
          <View style={styles.handleBar} />

          {/* Pinned Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <View style={styles.headerIconCircle}>
                <AppIcon
                  name="sparkles"
                  size={18}
                  color={isDarkMode ? theme.primary : Colors.primaryDark}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle}>Yeni Günlük Plan Oluştur</Text>
                <Text style={styles.sheetSubtitle}>
                  6 öğünlük kişisel klinik beslenme planı
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={handleRequestClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon name="x" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollViewRef}
            style={styles.scrollView}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={styles.scrollContent}
          >
              {/* Auto-Selected Calorie Target Summary Card */}
              <View style={styles.autoTargetCard}>
                <View style={styles.autoTargetHeader}>
                  <View style={styles.autoTargetEyebrow}>
                    <AppIcon
                      name="target"
                      size={13}
                      color={isDarkMode ? '#6EE7B7' : Colors.primaryDark}
                    />
                    <Text style={styles.autoTargetEyebrowText}>
                      OTOMATİK KALORİ HEDEFİ
                    </Text>
                  </View>
                  <View style={styles.autoBadge}>
                    <Text style={styles.autoBadgeText}>Otomatik</Text>
                  </View>
                </View>

                <View style={styles.autoMetricsRow}>
                  <View style={styles.autoMetricBlock}>
                    <Text style={styles.autoKcalValue}>
                      {autoPresetKcal}
                      <Text style={styles.autoKcalUnit}> kcal</Text>
                    </Text>
                    <Text style={styles.autoMetricCaption}>
                      Günlük plan seviyesi
                    </Text>
                  </View>

                  <View style={styles.autoMetricDivider} />

                  <View style={styles.autoMetricBlock}>
                    <Text style={styles.autoProteinValue}>
                      ~{estimatedProteinG}g
                    </Text>
                    <Text style={styles.autoMetricCaption}>
                      Tahmini günlük protein
                    </Text>
                  </View>
                </View>

                <Text style={styles.autoTargetNote}>
                  Profil hedefin ve yoğunluğa göre otomatik seçilir • 1200–3000 kcal
                </Text>
              </View>

              {/* Prompt 1: Plan Yoğunluğu */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Plan Yoğunluğu</Text>
                <View style={styles.optionCardsList}>
                  {intensityOptions.map((opt) => {
                    const active = selectedIntensity === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[
                          styles.optionCard,
                          active && styles.optionCardActive,
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setIntensityOverride(opt.value);
                        }}
                        disabled={busy}
                        activeOpacity={0.82}
                      >
                        <View style={styles.optionCardLeft}>
                          <View style={styles.optionTitleRow}>
                            <Text
                              style={[
                                styles.optionTitle,
                                active && styles.optionTitleActive,
                              ]}
                            >
                              {opt.title}
                            </Text>
                            {opt.recommended && (
                              <View style={styles.recommendedPill}>
                                <Text style={styles.recommendedPillText}>Önerilen</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.optionSubtitle}>{opt.subtitle}</Text>
                        </View>

                        <View style={styles.optionCardRight}>
                          <View
                            style={[
                              styles.deltaChip,
                              active && styles.deltaChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.deltaChipText,
                                active && styles.deltaChipTextActive,
                              ]}
                            >
                              {opt.deltaLabel}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.radioOuter,
                              active && styles.radioOuterActive,
                            ]}
                          >
                            {active && <View style={styles.radioInner} />}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Prompt 2: Protein Seviyesi */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Protein Seviyesi</Text>
                <View style={styles.optionCardsList}>
                  {PROTEIN_OPTIONS.map((opt) => {
                    const active = selectedProteinLevel === opt.value;
                    const grams = proteinEstimatesByLevel[opt.value];
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[
                          styles.optionCard,
                          active && styles.optionCardActive,
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setProteinOverride(opt.value);
                        }}
                        disabled={busy}
                        activeOpacity={0.82}
                      >
                        <View style={styles.optionCardLeft}>
                          <Text
                            style={[
                              styles.optionTitle,
                              active && styles.optionTitleActive,
                            ]}
                          >
                            {opt.title}
                          </Text>
                          <Text style={styles.optionSubtitle}>{opt.subtitle}</Text>
                        </View>

                        <View style={styles.optionCardRight}>
                          <View
                            style={[
                              styles.proteinChip,
                              active && styles.proteinChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.proteinChipText,
                                active && styles.proteinChipTextActive,
                              ]}
                            >
                              ~{grams}g/gün
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.radioOuter,
                              active && styles.radioOuterActive,
                            ]}
                          >
                            {active && <View style={styles.radioInner} />}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Optional Style Preference Quick Chips */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Beslenme Tarzı (İsteğe Bağlı)</Text>
                <View style={styles.chipsGrid}>
                  {STYLE_NOTE_CHIPS.map((chip) => {
                    const active = selectedChips.includes(chip);
                    return (
                      <TouchableOpacity
                        key={chip}
                        style={[
                          styles.styleChip,
                          active && styles.styleChipActive,
                        ]}
                        onPress={() => toggleChip(chip)}
                        disabled={busy}
                        activeOpacity={0.8}
                      >
                        {active && (
                          <AppIcon
                            name="check"
                            size={12}
                            color={isDarkMode ? theme.primary : Colors.primaryDark}
                            strokeWidth={2.5}
                          />
                        )}
                        <Text
                          style={[
                            styles.styleChipText,
                            active && styles.styleChipTextActive,
                          ]}
                        >
                          {chip}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Optional Free-text Style Note */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Ek Not</Text>
                <TextInput
                  style={styles.textInput}
                  value={customNote}
                  onChangeText={setCustomNote}
                  onFocus={() =>
                    setTimeout(
                      () => scrollViewRef.current?.scrollToEnd({ animated: true }),
                      120
                    )
                  }
                  placeholder="Örn: Sabah hızlı hazırlanabilir, akşam hafif olsun..."
                  placeholderTextColor={theme.textPlaceholder}
                  maxLength={160}
                  multiline
                  editable={!busy}
                  textAlignVertical="top"
                />
              </View>
          </ScrollView>

          {/* Pinned Confirm Submit Footer */}
          <View style={styles.footerBar}>
            <TouchableOpacity
              style={[styles.submitButton, busy && styles.submitButtonDisabled]}
              onPress={handleGenerate}
              disabled={busy}
              activeOpacity={0.85}
            >
              {busy ? (
                <ActivityIndicator size="small" color={theme.textInverse} />
              ) : (
                <AppIcon name="sparkles" size={18} color={theme.textInverse} />
              )}
              <Text style={styles.submitButtonText}>
                {busy ? 'Plan Oluşturuluyor...' : 'Onayla ve Planı Oluştur'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.55)',
    },
    sheet: {
      width: '100%',
      flexShrink: 1,
      overflow: 'hidden',
      backgroundColor: theme.surface,
      borderTopLeftRadius: BorderRadius.xxl,
      borderTopRightRadius: BorderRadius.xxl,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.sm,
      borderTopWidth: 1,
      borderColor: theme.border,
      ...Shadows.floating,
    },
    handleBar: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.borderDark,
      marginBottom: Spacing.md,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.md,
    },
    headerTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm + 2,
      flex: 1,
    },
    headerIconCircle: {
      width: 38,
      height: 38,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetTitle: {
      ...Typography.h3,
      color: theme.textPrimary,
    },
    sheetSubtitle: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 1,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scrollView: {
      flexShrink: 1,
      flexGrow: 0,
    },
    scrollContent: {
      paddingBottom: Spacing.xl,
    },
    footerBar: {
      flexShrink: 0,
      borderTopWidth: 1,
      borderTopColor: theme.border,
      paddingTop: Spacing.sm + 2,
      backgroundColor: theme.surface,
    },
    autoTargetCard: {
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.32)' : '#A7F3D0',
      borderRadius: BorderRadius.xl,
      padding: Spacing.md,
      marginBottom: Spacing.md + 2,
    },
    autoTargetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.sm,
    },
    autoTargetEyebrow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    autoTargetEyebrowText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    autoBadge: {
      paddingHorizontal: Spacing.sm,
      paddingVertical: 2,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.22)' : '#FFFFFF',
    },
    autoBadgeText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    autoMetricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: Spacing.xs + 2,
    },
    autoMetricBlock: {
      flex: 1,
    },
    autoMetricDivider: {
      width: 1,
      height: 34,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0',
      marginHorizontal: Spacing.md,
    },
    autoKcalValue: {
      ...Typography.h2,
      fontSize: 22,
      color: theme.textPrimary,
    },
    autoKcalUnit: {
      ...Typography.captionBold,
      fontSize: 13,
      color: theme.textSecondary,
    },
    autoProteinValue: {
      ...Typography.h2,
      fontSize: 20,
      color: isDarkMode ? '#60A5FA' : Colors.protein,
    },
    autoMetricCaption: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textSecondary,
      marginTop: 1,
    },
    autoTargetNote: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
      marginTop: 2,
    },
    sectionBlock: {
      marginBottom: Spacing.md + 2,
    },
    sectionLabel: {
      ...Typography.captionBold,
      color: theme.textPrimary,
      marginBottom: Spacing.sm,
    },
    optionCardsList: {
      gap: Spacing.xs + 2,
    },
    optionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 3,
      borderRadius: BorderRadius.lg,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    optionCardActive: {
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.14)' : '#F0FDF4',
      borderColor: theme.primary,
    },
    optionCardLeft: {
      flex: 1,
    },
    optionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    optionTitle: {
      ...Typography.bodyBold,
      fontSize: 14,
      color: theme.textPrimary,
    },
    optionTitleActive: {
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    recommendedPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.25)' : Colors.primaryLight,
    },
    recommendedPillText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    optionSubtitle: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
      marginTop: 2,
    },
    optionCardRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      flexShrink: 0,
    },
    deltaChip: {
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    deltaChipActive: {
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.2)' : '#FFFFFF',
      borderColor: theme.primary,
    },
    deltaChipText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: theme.textSecondary,
    },
    deltaChipTextActive: {
      color: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
    },
    proteinChip: {
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.16)' : Colors.proteinLight,
    },
    proteinChipActive: {
      backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.28)' : Colors.proteinLight,
    },
    proteinChipText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '700',
      color: isDarkMode ? '#93C5FD' : Colors.protein,
    },
    proteinChipTextActive: {
      color: isDarkMode ? '#BFDBFE' : Colors.protein,
    },
    radioOuter: {
      width: 18,
      height: 18,
      borderRadius: BorderRadius.full,
      borderWidth: 2,
      borderColor: theme.borderDark,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOuterActive: {
      borderColor: theme.primary,
    },
    radioInner: {
      width: 9,
      height: 9,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.primary,
    },
    chipsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs + 2,
    },
    styleChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm - 1,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    styleChipActive: {
      backgroundColor: isDarkMode ? theme.primaryMuted : Colors.primaryLight,
      borderColor: theme.primary,
    },
    styleChipText: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textSecondary,
    },
    styleChipTextActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    textInput: {
      minHeight: 70,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      ...Typography.body,
      fontSize: 14,
      color: theme.textPrimary,
    },
    submitButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.sm,
      backgroundColor: theme.primary,
      paddingVertical: Spacing.md,
      borderRadius: BorderRadius.lg,
      marginTop: Spacing.xs,
      ...Shadows.glow,
    },
    submitButtonDisabled: {
      opacity: 0.7,
    },
    submitButtonText: {
      ...Typography.bodyBold,
      color: theme.textInverse,
    },
  });
