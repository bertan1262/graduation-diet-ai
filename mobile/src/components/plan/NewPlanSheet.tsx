import React, { useState, useMemo } from 'react';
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
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { AppIcon } from '../common/AppIcon';
import {
  CALORIE_PRESETS,
  STYLE_NOTE_CHIPS,
  getClosestCaloriePreset,
} from './planUtils';

export interface NewPlanSheetProps {
  visible: boolean;
  defaultTargetCalories: number;
  isGenerating: boolean;
  isDarkMode: boolean;
  onClose: () => void;
  onSubmit: (opts: { targetKcal: number; styleNote?: string }) => Promise<void>;
}

export const NewPlanSheet: React.FC<NewPlanSheetProps> = ({
  visible,
  defaultTargetCalories,
  isGenerating,
  isDarkMode,
  onClose,
  onSubmit,
}) => {
  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const defaultPreset = useMemo(
    () => getClosestCaloriePreset(defaultTargetCalories),
    [defaultTargetCalories]
  );
  const [selectedKcalOverride, setSelectedKcalOverride] = useState<number | null>(null);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedKcal = selectedKcalOverride ?? defaultPreset;

  const resetForm = () => {
    setSelectedKcalOverride(null);
    setSelectedChips([]);
    setCustomNote('');
  };

  const handleRequestClose = () => {
    if (busy) return;
    resetForm();
    onClose();
  };

  const toggleChip = (chip: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((item) => item !== chip) : [...prev, chip]
    );
  };

  const busy = isGenerating || submitting;

  const handleGenerate = async () => {
    if (busy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const parts = [...selectedChips];
    const trimmedCustom = customNote.trim();
    if (trimmedCustom) {
      parts.push(trimmedCustom);
    }
    const combinedNote = parts.join(', ').slice(0, 200).trim();

    setSubmitting(true);
    try {
      await onSubmit({
        targetKcal: selectedKcal,
        styleNote: combinedNote.length > 0 ? combinedNote : undefined,
      });
      resetForm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <View style={styles.modalRoot}>
        {/* Explicit backdrop (RN 0.88 safe - no StyleSheet.absoluteFillObject) */}
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={handleRequestClose}
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetWrapper}
        >
          <View style={styles.sheet}>
            <View style={styles.handleBar} />

            {/* Header */}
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
                    6 öğünlük kişisel beslenme planı
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.closeBtn}
                onPress={handleRequestClose}
                disabled={busy}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon name="x" size={18} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
            >
              {/* Calorie Presets */}
              <View style={styles.sectionBlock}>
                <View style={styles.sectionLabelRow}>
                  <Text style={styles.sectionLabel}>Günlük Kalori Hedefi</Text>
                  <Text style={styles.profileHint}>
                    Profil hedefin: {Math.round(defaultTargetCalories)} kcal
                  </Text>
                </View>

                <View style={styles.chipsGrid}>
                  {CALORIE_PRESETS.map((kcal) => {
                    const active = selectedKcal === kcal;
                    return (
                      <TouchableOpacity
                        key={kcal}
                        style={[
                          styles.kcalChip,
                          active && styles.kcalChipActive,
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setSelectedKcalOverride(kcal);
                        }}
                        disabled={busy}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.kcalChipText,
                            active && styles.kcalChipTextActive,
                          ]}
                        >
                          {kcal} kcal
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Style Preference Quick Chips */}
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

              {/* Free-text Style Note */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Ek Not</Text>
                <TextInput
                  style={styles.textInput}
                  value={customNote}
                  onChangeText={setCustomNote}
                  placeholder="Örn: Sabah hızlı hazırlanabilir, akşam hafif olsun..."
                  placeholderTextColor={theme.textPlaceholder}
                  maxLength={160}
                  multiline
                  editable={!busy}
                  textAlignVertical="top"
                />
              </View>
            </ScrollView>

            {/* Primary Submit Button */}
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
                {busy ? 'Plan Oluşturuluyor...' : 'Planı Oluştur'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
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
    sheetWrapper: {
      width: '100%',
      maxHeight: '86%',
    },
    sheet: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: BorderRadius.xxl,
      borderTopRightRadius: BorderRadius.xxl,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.sm,
      paddingBottom: Platform.OS === 'ios' ? Spacing.xxl + 8 : Spacing.lg,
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
    scrollContent: {
      paddingBottom: Spacing.md,
    },
    sectionBlock: {
      marginBottom: Spacing.md + 2,
    },
    sectionLabelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: Spacing.sm,
    },
    sectionLabel: {
      ...Typography.captionBold,
      color: theme.textPrimary,
      marginBottom: Spacing.xs + 2,
    },
    profileHint: {
      ...Typography.tiny,
      color: theme.textMuted,
    },
    chipsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs + 2,
    },
    kcalChip: {
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      borderRadius: BorderRadius.full,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
    },
    kcalChipActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
    kcalChipText: {
      ...Typography.captionBold,
      fontSize: 13,
      color: theme.textSecondary,
    },
    kcalChipTextActive: {
      color: theme.textInverse,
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
      minHeight: 74,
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
