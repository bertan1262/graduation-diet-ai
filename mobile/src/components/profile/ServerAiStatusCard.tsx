import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Switch,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors, ThemeColors } from '../../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../../constants/theme';
import { useDietStore } from '../../store/useDietStore';
import { apiService } from '../../services/api';
import { AppIcon } from '../common/AppIcon';

export const ServerAiStatusCard: React.FC = () => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const useMockData = useDietStore((state) => state.useMockData);
  const setUseMockData = useDietStore((state) => state.setUseMockData);
  const customApiBaseUrl = useDietStore((state) => state.customApiBaseUrl);
  const setCustomApiBaseUrl = useDietStore((state) => state.setCustomApiBaseUrl);
  const systemHealth = useDietStore((state) => state.systemHealth);
  const isCheckingHealth = useDietStore((state) => state.isCheckingHealth);
  const refreshSystemHealth = useDietStore((state) => state.refreshSystemHealth);

  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const apiConfig = apiService.getConfig();
  const [urlInput, setUrlInput] = useState<string>(customApiBaseUrl ?? '');
  const [prevCustomUrl, setPrevCustomUrl] = useState<string | null>(customApiBaseUrl);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );

  if (prevCustomUrl !== customApiBaseUrl) {
    setPrevCustomUrl(customApiBaseUrl);
    setUrlInput(customApiBaseUrl ?? '');
  }

  const statusMeta = useMemo(() => {
    if (useMockData) {
      return {
        tone: 'amber' as const,
        label: 'Demo Modu',
        dotColor: '#F59E0B',
        bgColor: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
        borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
        textColor: isDarkMode ? '#FCD34D' : '#92400E',
        headline: 'Yerel Demo Veri Motoru Aktif',
        subtext: 'Sunucu bağlantısı olmadan çevrimdışı test verileri kullanılır.',
      };
    }

    if (!systemHealth) {
      return {
        tone: 'amber' as const,
        label: isCheckingHealth ? 'Kontrol Ediliyor' : 'Durum Bilinmiyor',
        dotColor: '#F59E0B',
        bgColor: isDarkMode ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
        borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
        textColor: isDarkMode ? '#FCD34D' : '#92400E',
        headline: 'Sunucu durumu henüz doğrulanmadı',
        subtext: 'Canlı bağlantıyı test etmek için aşağıdaki butona dokunun.',
      };
    }

    if (!systemHealth.reachable) {
      return {
        tone: 'red' as const,
        label: 'Ulaşılamıyor',
        dotColor: Colors.danger,
        bgColor: isDarkMode ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
        borderColor: isDarkMode ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
        textColor: isDarkMode ? '#FCA5A5' : '#B91C1C',
        headline: 'Backend Sunucusuna Ulaşılamıyor',
        subtext:
          systemHealth.errorMessage ||
          'LAN IP adresini veya backend servisinin çalıştığını kontrol edin.',
      };
    }

    if (systemHealth.aiServiceReachable && systemHealth.hasLoadedModel) {
      return {
        tone: 'green' as const,
        label: 'AI Hazır',
        dotColor: Colors.primary,
        bgColor: isDarkMode ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
        borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
        textColor: isDarkMode ? '#6EE7B7' : Colors.primaryDark,
        headline: 'Backend & Yerel AI Modeli Hazır',
        subtext: `Aktif model yüklü ve yanıt veriyor${
          typeof systemHealth.latencyMs === 'number' ? ` (${systemHealth.latencyMs} ms)` : ''
        }.`,
      };
    }

    return {
      tone: 'amber' as const,
      label: systemHealth.aiMockFallback ? 'AI Mock Yedek' : 'Model Yüklü Değil',
      dotColor: '#F59E0B',
      bgColor: isDarkMode ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
      textColor: isDarkMode ? '#FCD34D' : '#92400E',
      headline: systemHealth.aiServiceReachable
        ? 'Backend Açık • Yerel AI Modeli Bekleniyor'
        : 'Backend Açık • AI Servisine Ulaşılamıyor',
      subtext:
        systemHealth.errorMessage ||
        'LM Studio / yerel LLM sunucusunda bir modelin yüklü olduğundan emin olun.',
    };
  }, [useMockData, systemHealth, isCheckingHealth, isDarkMode]);

  const handleToggleMock = (nextMock: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    setUseMockData(nextMock);
    setFeedback(null);
    if (!nextMock) {
      void refreshSystemHealth();
    }
  };

  const handleTestAndSave = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setFeedback(null);

    const trimmed = urlInput.trim();
    const normalized = trimmed.length > 0 ? trimmed.replace(/\/+$/, '') : null;

    if (normalized && !/^https?:\/\/.+/i.test(normalized)) {
      setFeedback({
        type: 'err',
        text: 'Geçerli bir adres girin (ör. http://192.168.1.42:8000).',
      });
      return;
    }

    setCustomApiBaseUrl(normalized);
    if (useMockData) {
      setUseMockData(false);
    }

    const result = await refreshSystemHealth(normalized ?? undefined);
    if (result?.reachable && result.hasLoadedModel) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFeedback({
        type: 'ok',
        text: `Bağlantı başarılı (${result.latencyMs ?? 0} ms) • Model hazır.`,
      });
    } else if (result?.reachable) {
      setFeedback({
        type: 'warn',
        text: `Backend erişildi (${result.latencyMs ?? 0} ms), ancak yerel AI modeli yüklü değil.`,
      });
    } else {
      setFeedback({
        type: 'err',
        text:
          result?.errorMessage ||
          'Sunucuya ulaşılamadı. Cihazın aynı Wi-Fi ağında ve portun açık olduğunu doğrulayın.',
      });
    }
  };

  const handleResetDefault = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setUrlInput('');
    setCustomApiBaseUrl(null);
    setFeedback(null);
    if (!useMockData) {
      await refreshSystemHealth();
    }
  };

  const backendBaseUrl = apiConfig.baseUrl;
  const llmBaseUrl =
    systemHealth?.baseApiUrl && systemHealth.baseApiUrl !== backendBaseUrl
      ? systemHealth.baseApiUrl
      : null;

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <AppIcon name="server" size={16} color={theme.primary} strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Sunucu & Yerel AI Durumu</Text>
            <Text style={styles.sectionSub}>
              FastAPI backend, yerel LLM ve ağ bağlantısı yönetimi
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: statusMeta.bgColor,
              borderColor: statusMeta.borderColor,
            },
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: statusMeta.dotColor }]} />
          <Text style={[styles.statusPillText, { color: statusMeta.textColor }]}>
            {statusMeta.label}
          </Text>
        </View>
      </View>

      {/* Live Status Summary Banner */}
      <View
        style={[
          styles.statusBanner,
          {
            backgroundColor: statusMeta.bgColor,
            borderColor: statusMeta.borderColor,
          },
        ]}
      >
        <View style={styles.statusBannerTop}>
          <Text style={[styles.statusHeadline, { color: statusMeta.textColor }]}>
            {statusMeta.headline}
          </Text>
          <TouchableOpacity
            style={styles.quickRefreshBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              void refreshSystemHealth();
            }}
            disabled={isCheckingHealth}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {isCheckingHealth ? (
              <ActivityIndicator size="small" color={statusMeta.textColor} />
            ) : (
              <AppIcon name="refresh" size={14} color={statusMeta.textColor} strokeWidth={2.2} />
            )}
          </TouchableOpacity>
        </View>
        <Text style={styles.statusSubtext}>{statusMeta.subtext}</Text>
      </View>

      {/* Live Telemetry Grid (when live mode & health received) */}
      {!useMockData && systemHealth && (
        <View style={styles.telemetryGrid}>
          <View style={styles.telemetryRow}>
            <Text style={styles.telemetryLabel}>Backend API</Text>
            <Text
              style={[
                styles.telemetryValue,
                { color: systemHealth.reachable ? theme.primary : Colors.danger },
              ]}
            >
              {systemHealth.reachable
                ? `Çevrimiçi${
                    typeof systemHealth.latencyMs === 'number'
                      ? ` • ${systemHealth.latencyMs} ms`
                      : ''
                  }`
                : 'Erişilemiyor'}
            </Text>
          </View>

          <View style={styles.telemetryDivider} />

          <View style={styles.telemetryRow}>
            <Text style={styles.telemetryLabel}>Yerel LLM Sunucusu</Text>
            <Text
              style={[
                styles.telemetryValue,
                {
                  color:
                    systemHealth.llmServerReachable && systemHealth.hasLoadedModel
                      ? theme.primary
                      : isDarkMode
                      ? '#FCD34D'
                      : '#B45309',
                },
              ]}
            >
              {systemHealth.llmServerReachable
                ? systemHealth.hasLoadedModel
                  ? `Hazır (${systemHealth.loadedModels.length || 1} model)`
                  : 'Bağlı (Model Yok)'
                : 'Çevrimdışı'}
            </Text>
          </View>

          <View style={styles.telemetryDivider} />

          <View style={styles.telemetryRow}>
            <Text style={styles.telemetryLabel}>Sohbet Modeli</Text>
            <Text style={styles.telemetryValue} numberOfLines={1}>
              {systemHealth.activeChatModel || 'Belirtilmedi'}
            </Text>
          </View>

          <View style={styles.telemetryDivider} />

          <View style={styles.telemetryRow}>
            <Text style={styles.telemetryLabel}>Görsel Analiz Modeli</Text>
            <Text style={styles.telemetryValue} numberOfLines={1}>
              {systemHealth.activeVisionModel || 'Belirtilmedi'}
            </Text>
          </View>

          <View style={styles.telemetryDivider} />

          <View style={styles.telemetryRow}>
            <Text style={styles.telemetryLabel}>Aktif Backend Adresi</Text>
            <Text style={styles.telemetryValueMono} numberOfLines={1}>
              {backendBaseUrl}
            </Text>
          </View>

          {Boolean(llmBaseUrl) && (
            <>
              <View style={styles.telemetryDivider} />
              <View style={styles.telemetryRow}>
                <Text style={styles.telemetryLabel}>LLM Adresi</Text>
                <Text style={styles.telemetryValueMono} numberOfLines={1}>
                  {llmBaseUrl}
                </Text>
              </View>
            </>
          )}
        </View>
      )}

      {/* Live vs Demo Switch */}
      <View style={styles.switchRow}>
        <View style={styles.switchTextCol}>
          <Text style={styles.switchTitle}>Demo Modu (Çevrimdışı Veri)</Text>
          <Text style={styles.switchDesc}>
            Kapalıyken canlı FastAPI ve yerel AI modelleri kullanılır.
          </Text>
        </View>
        <Switch
          value={useMockData}
          onValueChange={handleToggleMock}
          trackColor={{ false: theme.border, true: theme.primaryLight }}
          thumbColor={useMockData ? theme.primary : '#f4f3f4'}
        />
      </View>

      {/* Editable Server Address Input */}
      <View style={styles.urlSection}>
        <View style={styles.urlLabelRow}>
          <AppIcon name="wifi" size={13} color={theme.textSecondary} strokeWidth={2.1} />
          <Text style={styles.urlLabel}>Sunucu Adresi (LAN IP / URL)</Text>
        </View>
        <TextInput
          style={styles.urlInput}
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder={`Varsayılan: ${apiConfig.baseUrl}`}
          placeholderTextColor={theme.textPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={() => {
            void handleTestAndSave();
          }}
        />

        {feedback && (
          <View
            style={[
              styles.feedbackBox,
              feedback.type === 'ok'
                ? styles.feedbackOk
                : feedback.type === 'warn'
                ? styles.feedbackWarn
                : styles.feedbackErr,
            ]}
          >
            <AppIcon
              name={feedback.type === 'ok' ? 'check' : 'alert'}
              size={13}
              color={
                feedback.type === 'ok'
                  ? theme.primary
                  : feedback.type === 'warn'
                  ? isDarkMode
                    ? '#FCD34D'
                    : '#B45309'
                  : isDarkMode
                  ? '#FCA5A5'
                  : Colors.danger
              }
              strokeWidth={2.3}
            />
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    feedback.type === 'ok'
                      ? isDarkMode
                        ? '#6EE7B7'
                        : Colors.primaryDark
                      : feedback.type === 'warn'
                      ? isDarkMode
                        ? '#FCD34D'
                        : '#92400E'
                      : isDarkMode
                      ? '#FCA5A5'
                      : '#B91C1C',
                },
              ]}
            >
              {feedback.text}
            </Text>
          </View>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.primaryBtn, isCheckingHealth && styles.btnDisabled]}
            onPress={() => {
              void handleTestAndSave();
            }}
            disabled={isCheckingHealth}
            activeOpacity={0.85}
          >
            {isCheckingHealth ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon name="refresh" size={14} color="#FFFFFF" strokeWidth={2.2} />
            )}
            <Text style={styles.primaryBtnText}>Bağlantıyı Test Et & Kaydet</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              void handleResetDefault();
            }}
            disabled={isCheckingHealth}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryBtnText}>Varsayılana Sıfırla</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Security Footnote */}
      <View style={styles.securityNoteRow}>
        <AppIcon name="shield" size={12} color={theme.textMuted} strokeWidth={2.1} />
        <Text style={styles.securityNoteText}>
          JWT Depolama:{' '}
          {apiConfig.isSecureStoreActive
            ? 'Expo SecureStore (Keychain / Keystore)'
            : 'Güvenli Yerel Depolama'}
          {systemHealth?.chatStore ? ` • Sohbet: ${systemHealth.chatStore}` : ''}
        </Text>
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
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: Spacing.sm,
      marginBottom: Spacing.md,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm + 2,
      flex: 1,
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
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 4,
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
    statusBanner: {
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      padding: Spacing.md,
      marginBottom: Spacing.md,
    },
    statusBannerTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
    },
    statusHeadline: {
      ...Typography.captionBold,
      fontSize: 13,
      flex: 1,
    },
    quickRefreshBtn: {
      width: 28,
      height: 28,
      borderRadius: BorderRadius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusSubtext: {
      ...Typography.tiny,
      color: theme.textSecondary,
      marginTop: 3,
      lineHeight: 16,
    },
    telemetryGrid: {
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      marginBottom: Spacing.md,
    },
    telemetryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 5,
      gap: Spacing.sm,
    },
    telemetryLabel: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: theme.textMuted,
    },
    telemetryValue: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textPrimary,
      flexShrink: 1,
      textAlign: 'right',
    },
    telemetryValueMono: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: theme.textSecondary,
      flexShrink: 1,
      textAlign: 'right',
    },
    telemetryDivider: {
      height: 1,
      backgroundColor: theme.border,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.xs,
      marginBottom: Spacing.md,
      gap: Spacing.md,
    },
    switchTextCol: {
      flex: 1,
    },
    switchTitle: {
      ...Typography.bodyBold,
      fontSize: 14,
      color: theme.textPrimary,
    },
    switchDesc: {
      ...Typography.tiny,
      color: theme.textMuted,
      marginTop: 2,
      lineHeight: 16,
    },
    urlSection: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
      paddingTop: Spacing.md,
    },
    urlLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: Spacing.xs + 2,
    },
    urlLabel: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textSecondary,
    },
    urlInput: {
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
    feedbackBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: Spacing.sm,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: Spacing.xs + 2,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
    },
    feedbackOk: {
      backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0',
    },
    feedbackWarn: {
      backgroundColor: isDarkMode ? 'rgba(245, 158, 11, 0.14)' : '#FEF3C7',
      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
    },
    feedbackErr: {
      backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#FEE2E2',
      borderColor: isDarkMode ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
    },
    feedbackText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      flex: 1,
    },
    actionsRow: {
      marginTop: Spacing.sm + 2,
      gap: Spacing.xs + 2,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: theme.primary,
      paddingVertical: Spacing.sm + 4,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.lg,
      minHeight: 42,
      ...Shadows.subtle,
    },
    btnDisabled: {
      opacity: 0.7,
    },
    primaryBtnText: {
      ...Typography.captionBold,
      fontSize: 13,
      color: '#FFFFFF',
    },
    secondaryBtn: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: Spacing.sm + 1,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.lg,
      backgroundColor: theme.surfaceSubtle,
      borderWidth: 1,
      borderColor: theme.border,
      minHeight: 38,
    },
    secondaryBtnText: {
      ...Typography.captionBold,
      fontSize: 12,
      color: theme.textSecondary,
    },
    securityNoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: Spacing.md,
      paddingTop: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    securityNoteText: {
      ...Typography.tiny,
      fontSize: 10,
      color: theme.textMuted,
      flex: 1,
    },
  });
