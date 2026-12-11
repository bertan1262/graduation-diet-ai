import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { BackendUser } from '../../types';
import { useDietStore } from '../../store/useDietStore';
import { apiService, mapBackendProfileToUserProfile } from '../../services/api';
import { AppIcon } from '../common/AppIcon';

export const AuthCard: React.FC = () => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const useMockData = useDietStore((state) => state.useMockData);
  const authRevision = useDietStore((state) => state.authRevision);
  const userProfile = useDietStore((state) => state.userProfile);
  const updateProfile = useDietStore((state) => state.updateProfile);

  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [isFormExpanded, setIsFormExpanded] = useState<boolean>(false);
  const [user, setUser] = useState<BackendUser | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (useMockData) {
        if (mounted) {
          setUser(null);
          setIsCheckingSession(false);
        }
        return;
      }
      try {
        const me = await apiService.getMe();
        if (mounted) {
          setUser(me);
        }
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setIsCheckingSession(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [useMockData, authRevision]);

  const syncProfileAfterAuth = async (authedUser: BackendUser | null) => {
    try {
      const remoteProfile = await apiService.getMyProfile();
      if (remoteProfile) {
        updateProfile(mapBackendProfileToUserProfile(remoteProfile, authedUser?.username));
        return;
      }
      // If user has no backend profile yet, push local profile cleanly
      if (authedUser && userProfile.weightKg > 0 && userProfile.heightCm > 0) {
        const saved = await apiService.updateMyProfile({
          full_name: userProfile.name || authedUser.username,
          weight_kg: userProfile.weightKg,
          height_cm: userProfile.heightCm,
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
        updateProfile(mapBackendProfileToUserProfile(saved, authedUser.username));
      }
    } catch {
      // Non-blocking: local profile remains intact if offline
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);

    if (useMockData) {
      setErrorMessage('Bulut hesabı için Sunucu & Yerel AI Durumu kartından Demo Modunu kapatın.');
      return;
    }

    if (mode === 'register') {
      if (username.trim().length < 3) {
        setErrorMessage('Kullanıcı adı en az 3 karakter olmalıdır.');
        return;
      }
      if (!email.includes('@')) {
        setErrorMessage('Geçerli bir e-posta adresi girin.');
        return;
      }
      if (password.length < 8) {
        setErrorMessage('Şifre en az 8 karakter olmalıdır.');
        return;
      }
    } else {
      if (username.trim().length < 3) {
        setErrorMessage('Kullanıcı adı veya e-posta girin.');
        return;
      }
      if (!password) {
        setErrorMessage('Şifrenizi girin.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const tokenRes =
        mode === 'register'
          ? await apiService.register(username.trim(), email.trim(), password)
          : await apiService.login(username.trim(), password);

      const resolvedUser = tokenRes.user ?? (await apiService.getMe());
      setUser(resolvedUser);
      setIsFormExpanded(false);
      setPassword('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await syncProfileAfterAuth(resolvedUser);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'İşlem sırasında bir hata oluştu. Tekrar deneyin.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Oturumu Kapat', 'Bulut hesabınızdan çıkış yapmak istediğinize emin misiniz?', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Çıkış Yap',
        style: 'destructive',
        onPress: async () => {
          await apiService.logout();
          setUser(null);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
      },
    ]);
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIconCircle}>
            <AppIcon
              name={user ? 'shield' : 'login'}
              size={16}
              color={theme.primary}
              strokeWidth={2.2}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>DietAI Bulut Hesabı</Text>
            <Text style={styles.sectionSub}>
              {user
                ? 'Profil, öğün ve sohbet geçmişi PostgreSQL / MongoDB ile senkron'
                : 'Verilerinizi cihazlar arasında saklamak için giriş yapın'}
            </Text>
          </View>
        </View>
      </View>

      {isCheckingSession ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={theme.primary} />
          <Text style={styles.loadingText}>Oturum kontrol ediliyor...</Text>
        </View>
      ) : user ? (
        <View style={styles.authedBox}>
          <View style={styles.authedUserRow}>
            <View style={styles.authedAvatar}>
              <AppIcon name="profile" size={18} color={theme.primary} strokeWidth={2.1} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.authedNameRow}>
                <Text style={styles.authedUsername}>@{user.username}</Text>
                <View style={styles.statusPill}>
                  <View style={styles.statusDot} />
                  <Text style={styles.statusPillText}>Bağlı</Text>
                </View>
              </View>
              <Text style={styles.authedEmail} numberOfLines={1}>
                {user.email}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogout}
            activeOpacity={0.8}
          >
            <AppIcon name="logout" size={15} color={theme.danger} strokeWidth={2.1} />
            <Text style={styles.logoutBtnText}>Oturumu Kapat</Text>
          </TouchableOpacity>
        </View>
      ) : !isFormExpanded ? (
        <TouchableOpacity
          style={styles.expandToggleBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setIsFormExpanded(true);
            setErrorMessage(null);
          }}
          activeOpacity={0.8}
        >
          <View style={styles.expandToggleLeft}>
            <AppIcon
              name="login"
              size={15}
              color={isDarkMode ? theme.primary : Colors.primaryDark}
              strokeWidth={2.2}
            />
            <Text style={styles.expandToggleText}>Giriş Yap veya Hesap Oluştur</Text>
          </View>
          <AppIcon name="chevronDown" size={16} color={theme.textMuted} strokeWidth={2.1} />
        </TouchableOpacity>
      ) : (
        <View>
          <TouchableOpacity
            style={styles.collapseLinkRow}
            onPress={() => {
              setIsFormExpanded(false);
              setErrorMessage(null);
            }}
            activeOpacity={0.75}
          >
            <Text style={styles.collapseLinkText}>Formu Gizle</Text>
          </TouchableOpacity>

          {/* Mode Switcher */}
          <View style={styles.segmentRow}>
            <TouchableOpacity
              style={[styles.segmentBtn, mode === 'login' && styles.segmentBtnActive]}
              onPress={() => {
                setMode('login');
                setErrorMessage(null);
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>
                Giriş Yap
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, mode === 'register' && styles.segmentBtnActive]}
              onPress={() => {
                setMode('register');
                setErrorMessage(null);
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, mode === 'register' && styles.segmentTextActive]}>
                Kayıt Ol
              </Text>
            </TouchableOpacity>
          </View>

          {/* Compact Inputs */}
          <View style={styles.formStack}>
            <TextInput
              style={styles.input}
              placeholder={mode === 'register' ? 'Kullanıcı adı (ör. bertan_ai)' : 'Kullanıcı adı veya e-posta'}
              placeholderTextColor={theme.textPlaceholder}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {mode === 'register' && (
              <TextInput
                style={styles.input}
                placeholder="E-posta adresi"
                placeholderTextColor={theme.textPlaceholder}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}

            <TextInput
              style={styles.input}
              placeholder={mode === 'register' ? 'Şifre (en az 8 karakter)' : 'Şifre'}
              placeholderTextColor={theme.textPlaceholder}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={true}
              autoCapitalize="none"
            />
          </View>

          {errorMessage && (
            <View style={styles.errorBox}>
              <AppIcon name="alert" size={14} color={theme.danger} strokeWidth={2.1} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isSubmitting}
            activeOpacity={0.85}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <AppIcon name="login" size={16} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.submitBtnText}>
                  {mode === 'register' ? 'Hesap Oluştur & Senkronize Et' : 'Giriş Yap'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}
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
      marginBottom: Spacing.md,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm + 2,
    },
    headerIconCircle: {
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
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingVertical: Spacing.sm,
    },
    loadingText: {
      ...Typography.caption,
      color: theme.textMuted,
    },
    authedBox: {
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      padding: Spacing.md,
      borderWidth: 1,
      borderColor: theme.border,
      gap: Spacing.md,
    },
    authedUserRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm + 2,
    },
    authedAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.primaryMuted,
      borderWidth: 1,
      borderColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    authedNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs + 2,
    },
    authedUsername: {
      ...Typography.bodyBold,
      color: theme.textPrimary,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: Spacing.xs + 2,
      paddingVertical: 2,
      borderRadius: BorderRadius.full,
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.2)' : Colors.primaryLight,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.primary,
    },
    statusPillText: {
      ...Typography.tiny,
      fontSize: 10,
      fontWeight: '700',
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    authedEmail: {
      ...Typography.caption,
      color: theme.textMuted,
      marginTop: 1,
    },
    logoutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: Spacing.sm,
      borderRadius: BorderRadius.md,
      backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
    },
    logoutBtnText: {
      ...Typography.captionBold,
      color: theme.danger,
    },
    segmentRow: {
      flexDirection: 'row',
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      padding: 3,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: Spacing.md,
    },
    segmentBtn: {
      flex: 1,
      paddingVertical: Spacing.xs + 2,
      borderRadius: BorderRadius.md,
      alignItems: 'center',
    },
    segmentBtnActive: {
      backgroundColor: theme.surface,
      ...Shadows.subtle,
    },
    segmentText: {
      ...Typography.captionBold,
      color: theme.textMuted,
    },
    segmentTextActive: {
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    formStack: {
      gap: Spacing.sm,
      marginBottom: Spacing.md,
    },
    input: {
      height: 44,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.md,
      ...Typography.body,
      fontSize: 14,
      color: theme.textPrimary,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
      borderRadius: BorderRadius.md,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: Spacing.xs + 2,
      marginBottom: Spacing.md,
    },
    errorText: {
      ...Typography.tiny,
      fontSize: 11,
      color: isDarkMode ? '#FCA5A5' : '#B91C1C',
      flex: 1,
    },
    submitBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: Colors.primary,
      paddingVertical: Spacing.md - 2,
      borderRadius: BorderRadius.lg,
      ...Shadows.subtle,
    },
    submitBtnDisabled: {
      opacity: 0.7,
    },
    submitBtnText: {
      ...Typography.captionBold,
      fontSize: 14,
      color: '#FFFFFF',
    },
    expandToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 4,
    },
    expandToggleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    expandToggleText: {
      ...Typography.captionBold,
      fontSize: 13,
      color: isDarkMode ? theme.primary : Colors.primaryDark,
    },
    collapseLinkRow: {
      alignSelf: 'flex-end',
      marginBottom: Spacing.xs + 2,
    },
    collapseLinkText: {
      ...Typography.tiny,
      fontWeight: '700',
      color: theme.textMuted,
    },
  });
