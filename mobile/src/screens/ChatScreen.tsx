import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TextInput,
  TouchableOpacity,
  Keyboard,
  LayoutAnimation,
  Platform,
  Alert,
} from 'react-native';
import { Colors, getThemeColors, ThemeColors } from '../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../constants/theme';
import { ChatMessage, PlanSwapAction, SuggestedMealAction, UserDietContext } from '../types';
import { ChatBubble } from '../components/chat/ChatBubble';
import { QuickPromptChips } from '../components/chat/QuickPromptChips';
import { TypingIndicator } from '../components/chat/TypingIndicator';
import { AppIcon } from '../components/common/AppIcon';
import { useDietStore } from '../store/useDietStore';
import { secureStorage } from '../services/secureStorage';
import { getLocalIsoDate } from '../utils/dateUtils';
import {
  apiService,
  isMedicalQuery,
  generateContextualMockDietitianResponse,
} from '../services/api';

export interface ChatScreenProps {
  isActive?: boolean;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({ isActive = true }) => {
  // Atomic store selectors to prevent unnecessary re-renders
  const userProfile = useDietStore((state) => state.userProfile);
  const todayMeals = useDietStore((state) => state.todayMeals);
  const waterIntakeMl = useDietStore((state) => state.waterIntakeMl);
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const messages = useDietStore((state) => state.chatMessages);
  const addChatMessage = useDietStore((state) => state.addChatMessage);
  const updateChatMessage = useDietStore((state) => state.updateChatMessage);
  const setChatMessages = useDietStore((state) => state.setChatMessages);
  const clearChatMessages = useDietStore((state) => state.clearChatMessages);
  const addMeal = useDietStore((state) => state.addMeal);
  const updateMeal = useDietStore((state) => state.updateMeal);
  const getDailySummary = useDietStore((state) => state.getDailySummary);
  const useMockData = useDietStore((state) => state.useMockData);
  const pendingChatPrompt = useDietStore((state) => state.pendingChatPrompt);
  const setPendingChatPrompt = useDietStore((state) => state.setPendingChatPrompt);
  const systemHealth = useDietStore((state) => state.systemHealth);
  const isCheckingHealth = useDietStore((state) => state.isCheckingHealth);
  const refreshSystemHealth = useDietStore((state) => state.refreshSystemHealth);
  const applyChatPlanSwap = useDietStore((state) => state.applyChatPlanSwap);
  const markSuggestedMealAdded = useDietStore((state) => state.markSuggestedMealAdded);

  const theme = getThemeColors(isDarkMode);
  const styles = useMemo(() => createStyles(theme, isDarkMode), [theme, isDarkMode]);

  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isStreamingActive, setIsStreamingActive] = useState(false);
  const [keyboardPadding, setKeyboardPadding] = useState(0);

  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);

  // Abort any active SSE stream on unmount
  useEffect(() => {
    return () => {
      apiService.abortActiveChatStream();
    };
  }, []);

  // Refresh live backend/model health on mount or when chat tab activates
  useEffect(() => {
    if (!isActive || useMockData) return;
    const lastCheckedMs = systemHealth?.checkedAt ? Date.parse(systemHealth.checkedAt) : 0;
    const isStale = !lastCheckedMs || Date.now() - lastCheckedMs > 30000;
    if (isStale) {
      refreshSystemHealth().catch(() => {});
    }
  }, [isActive, useMockData, systemHealth?.checkedAt, refreshSystemHealth]);

  // Exact iOS keyboard height compensation (guarded by isActive so hidden tabs never animate)
  useEffect(() => {
    if (!isActive || Platform.OS !== 'ios') return;

    const updateOverlap = (screenY: number, duration = 220) => {
      containerRef.current?.measureInWindow((_x: number, y: number, _w: number, height: number) => {
        const containerBottomY = y + height;
        const overlap = Math.max(0, Math.ceil(containerBottomY - screenY));
        LayoutAnimation.configureNext({
          duration: Math.max(duration, 150),
          update: { type: LayoutAnimation.Types.keyboard },
        });
        setKeyboardPadding(overlap);
      });
    };

    const showSub = Keyboard.addListener('keyboardWillShow', (e) => {
      updateOverlap(e.endCoordinates.screenY, e.duration);
    });
    const frameSub = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      updateOverlap(e.endCoordinates.screenY, e.duration);
    });
    const hideSub = Keyboard.addListener('keyboardWillHide', (e) => {
      LayoutAnimation.configureNext({
        duration: Math.max(e.duration || 200, 150),
        update: { type: LayoutAnimation.Types.keyboard },
      });
      setKeyboardPadding(0);
    });

    return () => {
      showSub.remove();
      frameSub.remove();
      hideSub.remove();
    };
  }, [isActive]);

  // Hydrate MongoDB chat history on mount when live & authenticated
  useEffect(() => {
    if (useMockData) return;
    let isMounted = true;

    (async () => {
      try {
        const token = await secureStorage.getAuthToken();
        if (!token || !isMounted) return;
        const history = await apiService.getChatHistory();
        if (isMounted && history.messages && history.messages.length > 0) {
          setChatMessages(history.messages);
        }
      } catch {
        // Silently keep local persisted chat messages if offline
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [useMockData, setChatMessages]);

  // Auto-scroll to latest message
  useEffect(() => {
    const timer = setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(timer);
  }, [messages, isTyping]);

  const getTimeString = () => {
    return new Intl.DateTimeFormat('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  };

  // Build client-side user context payload for personalized dietary suggestions
  const buildUserContext = useCallback((): UserDietContext => {
    const summary = getDailySummary();
    const { activeDietPlan, planCompletions } = useDietStore.getState();
    const todayKey = getLocalIsoDate();
    const todayDoneMap = planCompletions?.[todayKey] || {};

    return {
      targetCalories: userProfile.targetCalories,
      consumedCalories: summary.totalCalories,
      remainingCalories: summary.remainingCalories,
      consumedProtein: summary.totalProtein,
      targetProtein: userProfile.targetProteinGrams,
      consumedCarbs: summary.totalCarbs,
      targetCarbs: userProfile.targetCarbsGrams,
      consumedFat: summary.totalFat,
      targetFat: userProfile.targetFatGrams,
      waterIntakeMl,
      waterGoalMl: userProfile.waterGoalMl,
      goal: userProfile.dietaryGoal,
      currentWeightKg: userProfile.weightKg,
      targetWeightKg: userProfile.targetWeightKg,
      bmr: userProfile.bmr,
      recentMealNames: todayMeals.slice(-5).map((m) => m.name),
      ...(activeDietPlan
        ? {
            activePlan: {
              title: activeDietPlan.title,
              targetKcal: activeDietPlan.targetKcal,
              slots: activeDietPlan.slots.map((slot) => ({
                slotId: slot.slotId,
                label: slot.label,
                time: slot.time,
                instructions: slot.instructions,
                targetKcal: slot.targetKcal,
                done: Boolean(todayDoneMap[slot.slotId]),
              })),
            },
          }
        : {}),
    };
  }, [getDailySummary, userProfile, waterIntakeMl, todayMeals]);

  const handleClearHistory = () => {
    Alert.alert(
      'Sohbeti Sıfırla',
      'Diyetisyen ile olan mesaj geçmişini temizlemek ve yeni bir konuşma başlatmak istediğinize emin misiniz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sıfırla',
          style: 'destructive',
          onPress: () => {
            apiService.abortActiveChatStream();
            setIsStreamingActive(false);
            setIsTyping(false);
            clearChatMessages();
            if (!useDietStore.getState().useMockData) {
              apiService.clearChatHistory().catch(() => {});
            }
          },
        },
      ]
    );
  };

  const handleAddSuggestedMeal = (meal: SuggestedMealAction, messageId: string) => {
    const payload = {
      name: meal.name,
      portionGrams: meal.portionGrams,
      mealType: meal.mealType,
      calories: meal.calories,
      proteinGrams: meal.proteinGrams,
      carbsGrams: meal.carbsGrams,
      fatGrams: meal.fatGrams,
      fiberGrams: meal.fiberGrams,
      sugarGrams: meal.sugarGrams,
      sodiumMg: meal.sodiumMg,
    };
    const created = addMeal(payload);
    markSuggestedMealAdded(messageId);
    if (!useDietStore.getState().useMockData) {
      apiService
        .createMealLog(payload)
        .then((res) => {
          if (res?.id && created?.id) {
            updateMeal(created.id, { backendMealId: res.id });
          }
        })
        .catch(() => {});
    }
  };

  const handleApplyPlanSwap = useCallback(
    async (swap: PlanSwapAction, messageId: string): Promise<boolean> => {
      if (!useDietStore.getState().activeDietPlan) {
        Alert.alert(
          'Aktif Plan Bulunamadı',
          'Bu değişikliği uygulamak için önce Ana Sayfa veya Plan sekmesinden bir günlük plan oluşturun.'
        );
        return false;
      }
      return applyChatPlanSwap(swap, messageId);
    },
    [applyChatPlanSwap]
  );

  const handleSendMessage = useCallback(
    (textToSend?: string) => {
      const rawText = textToSend !== undefined ? textToSend : inputText;
      const trimmed = rawText.trim();
      if (!trimmed || isTyping) return;

      const userMessage: ChatMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        content: trimmed,
        timestamp: getTimeString(),
      };

      addChatMessage(userMessage);
      if (textToSend === undefined) {
        setInputText('');
      }
      setIsStreamingActive(false);
      setIsTyping(true);

      const clientContext = buildUserContext();
      const useMock = useDietStore.getState().useMockData;

      if (useMock) {
        // Deterministic offline context-aware reply (with real planSwap support)
        setTimeout(() => {
          const isMedical = isMedicalQuery(trimmed);
          const mockResp = isMedical
            ? {
                content:
                  'Sağlığınız her şeyden önemlidir. DietAI genel beslenme ve kalori rehberliği sunar; tıbbi tanı koyamaz ve ilaç tedavisi öneremez. Lütfen bu durumu mutlaka hekiminize veya uzman bir klinik diyetisyene danışınız.',
              }
            : generateContextualMockDietitianResponse(trimmed, clientContext);

          const assistantMessage: ChatMessage = {
            id: `assistant-${Date.now()}`,
            sender: 'assistant',
            content: mockResp.content,
            timestamp: getTimeString(),
            isMedicalWarning: isMedical,
            safety_flag_triggered: isMedical,
            ...(mockResp.planSwap ? { planSwap: mockResp.planSwap } : {}),
          };

          addChatMessage(assistantMessage);
          setIsTyping(false);
        }, 700);
      } else {
        // Live backend streaming integration (updates bubble token-by-token as LM Studio generates)
        const streamMsgId = `assistant-${Date.now()}`;
        let bubbleCreated = false;
        let lastStreamedText = '';

        apiService
          .streamChatMessage(trimmed, clientContext, (accumulatedText) => {
            lastStreamedText = accumulatedText;
            if (!bubbleCreated) {
              bubbleCreated = true;
              setIsStreamingActive(true);
              addChatMessage({
                id: streamMsgId,
                sender: 'assistant',
                content: accumulatedText,
                timestamp: getTimeString(),
              });
            } else {
              updateChatMessage(streamMsgId, { content: accumulatedText });
            }
          })
          .then((liveMessage) => {
            const isWarning = Boolean(
              liveMessage.isMedicalWarning || liveMessage.safety_flag_triggered
            );
            if (!bubbleCreated) {
              addChatMessage({
                ...liveMessage,
                isMedicalWarning: isWarning,
                safety_flag_triggered: isWarning,
                suggestedMeal: liveMessage.suggestedMeal,
                planSwap: liveMessage.planSwap,
                timestamp: getTimeString(),
              });
            } else {
              updateChatMessage(streamMsgId, {
                content: liveMessage.content,
                isMedicalWarning: isWarning,
                safety_flag_triggered: isWarning,
                suggestedMeal: liveMessage.suggestedMeal,
                planSwap: liveMessage.planSwap,
                timestamp: getTimeString(),
              });
            }
          })
          .catch((err: any) => {
            if (err?.name === 'AbortError' || err?.message === 'STREAM_ABORTED') {
              return;
            }
            const realError =
              err instanceof Error && err.message
                ? err.message
                : 'Sunucuya şu anda ulaşılamadı. Bağlantınızı kontrol edip mesajınızı tekrar gönderin.';

            if (bubbleCreated && lastStreamedText.trim().length > 0) {
              updateChatMessage(streamMsgId, {
                content: `${lastStreamedText.trim()}\n\n⚠️ Akış kesintiye uğradı: ${realError}`,
              });
            } else if (bubbleCreated) {
              updateChatMessage(streamMsgId, { content: `⚠️ ${realError}` });
            } else {
              addChatMessage({
                id: streamMsgId,
                sender: 'assistant',
                content: `⚠️ ${realError}`,
                timestamp: getTimeString(),
              });
            }
          })
          .finally(() => {
            setIsStreamingActive(false);
            setIsTyping(false);
          });
      }
    },
    [inputText, isTyping, addChatMessage, updateChatMessage, buildUserContext]
  );

  // Consume pendingChatPrompt from Dashboard/Plan/Camera handoff when active
  useEffect(() => {
    if (!isActive || !pendingChatPrompt || !pendingChatPrompt.trim() || isTyping) return;
    const promptToRun = pendingChatPrompt.trim();
    const timer = setTimeout(() => {
      setPendingChatPrompt(null);
      handleSendMessage(promptToRun);
    }, 0);
    return () => clearTimeout(timer);
  }, [isActive, pendingChatPrompt, isTyping, setPendingChatPrompt, handleSendMessage]);

  const headerStatusInfo = useMemo(() => {
    if (useMockData) {
      return {
        dotStyle: styles.mockDot,
        label: 'Demo Modu • Çevrimdışı Veri',
      };
    }
    if (!systemHealth) {
      return {
        dotStyle: isCheckingHealth ? styles.mockDot : styles.onlineDot,
        label: isCheckingHealth ? 'Sunucu kontrol ediliyor...' : 'Çevrimiçi • Beslenme Koçu',
      };
    }
    if (!systemHealth.reachable) {
      return {
        dotStyle: styles.errorDot,
        label: 'Sunucuya Ulaşılamıyor',
      };
    }
    if (!systemHealth.aiServiceReachable || !systemHealth.llmServerReachable || !systemHealth.hasLoadedModel) {
      return {
        dotStyle: styles.mockDot,
        label: systemHealth.aiMockFallback
          ? 'Sunucu Aktif • Yedek Yanıt Modu'
          : 'Yerel AI Modeli Yüklü Değil',
      };
    }
    const rawModel = systemHealth.activeChatModel || systemHealth.loadedModels[0] || '';
    const shortModel = rawModel.split('/').pop() || rawModel;
    const clippedModel = shortModel.length > 22 ? `${shortModel.slice(0, 20)}…` : shortModel;
    return {
      dotStyle: styles.onlineDot,
      label: clippedModel
        ? `${clippedModel} • ${systemHealth.latencyMs} ms`
        : `Model Hazır • ${systemHealth.latencyMs} ms`,
    };
  }, [useMockData, systemHealth, isCheckingHealth, styles.mockDot, styles.onlineDot, styles.errorDot]);

  const effectiveKeyboardPadding = isActive ? keyboardPadding : 0;

  return (
    <View
      ref={containerRef}
      collapsable={false}
      style={[
        styles.screenContainer,
        effectiveKeyboardPadding > 0 && { paddingBottom: effectiveKeyboardPadding },
      ]}
    >
      {/* 1. Header Bar with Clear Chat Action */}
      <View style={styles.topHeader}>
        <View style={styles.headerTitleGroup}>
          <View style={styles.headerAvatar}>
            <AppIcon name="sparkles" size={18} color={theme.primary} strokeWidth={2.2} />
          </View>
          <View style={styles.headerTextCol}>
            <Text style={styles.headerTitle}>DietAI Diyetisyeni</Text>
            <View style={styles.headerStatusRow}>
              <View style={[styles.onlineDot, headerStatusInfo.dotStyle]} />
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {headerStatusInfo.label}
              </Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={styles.clearButton}
          onPress={handleClearHistory}
          activeOpacity={0.7}
        >
          <AppIcon
            name="trash"
            size={13}
            color={isDarkMode ? '#94A3B8' : '#64748B'}
            strokeWidth={2.1}
          />
          <Text style={styles.clearButtonText}>Sıfırla</Text>
        </TouchableOpacity>
      </View>

      {/* 2. Legal Safety Guardrail Banner */}
      <View style={styles.safetyBanner}>
        <View style={styles.safetyIconWrap}>
          <AppIcon
            name="shield"
            size={15}
            color={isDarkMode ? '#93C5FD' : '#1E40AF'}
            strokeWidth={2.1}
          />
        </View>
        <Text style={styles.safetyText}>
          <Text style={styles.safetyBold}>Tıbbi Sorumluluk Reddi: </Text>
          DietAI genel beslenme ve kalori rehberliği sunar; tıbbi tanı koyamaz ve ilaç tedavisi öneremez.
        </Text>
      </View>

      {/* 3. Messages Stream */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ChatBubble
            message={item}
            onAddSuggestedMeal={handleAddSuggestedMeal}
            onApplyPlanSwap={handleApplyPlanSwap}
          />
        )}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="interactive"
        ListFooterComponent={isTyping && !isStreamingActive ? <TypingIndicator /> : undefined}
      />

      {/* 4. Interactive Quick Prompt Suggestion Chips (hidden while typing so keyboard & input have full space) */}
      {effectiveKeyboardPadding === 0 && (
        <QuickPromptChips
          onSelectPrompt={(promptText) => handleSendMessage(promptText)}
          disabled={isTyping}
        />
      )}

      {/* 5. Interactive Input Bar */}
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.textInput}
          placeholder="Diyetisyeninize bir soru sorun..."
          placeholderTextColor={theme.textPlaceholder}
          value={inputText}
          onChangeText={setInputText}
          multiline={true}
          maxLength={300}
        />

        <TouchableOpacity
          style={[
            styles.sendButton,
            !inputText.trim() && styles.sendButtonDisabled,
          ]}
          onPress={() => handleSendMessage()}
          disabled={!inputText.trim() || isTyping}
          activeOpacity={0.8}
        >
          <AppIcon name="send" size={18} color="#FFFFFF" strokeWidth={2.4} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (theme: ThemeColors, isDarkMode: boolean) =>
  StyleSheet.create({
    screenContainer: {
      flex: 1,
      backgroundColor: theme.background,
    },
    topHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      backgroundColor: theme.surface,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      ...Shadows.subtle,
    },
    headerTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: Spacing.sm,
    },
    headerTextCol: {
      flex: 1,
    },
    headerAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDarkMode ? '#1E293B' : Colors.primaryMuted,
      borderWidth: 1,
      borderColor: isDarkMode ? '#334155' : Colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: Spacing.sm,
    },
    headerAvatarEmoji: {
      fontSize: 18,
    },
    headerTitle: {
      ...Typography.subtitle,
      fontSize: 15,
      fontWeight: '700',
      color: theme.textPrimary,
    },
    headerStatusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    onlineDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.primary,
      marginRight: 5,
    },
    mockDot: {
      backgroundColor: '#F59E0B',
    },
    errorDot: {
      backgroundColor: '#EF4444',
    },
    headerSubtitle: {
      ...Typography.tiny,
      fontSize: 11,
      color: theme.textMuted,
    },
    clearButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.md,
      backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9',
      borderWidth: 1,
      borderColor: isDarkMode ? '#334155' : '#E2E8F0',
    },
    clearButtonText: {
      ...Typography.tiny,
      fontSize: 11,
      fontWeight: '600',
      color: isDarkMode ? '#94A3B8' : '#64748B',
    },
    safetyBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDarkMode ? '#172554' : '#EFF6FF',
      paddingVertical: Spacing.xs + 2,
      paddingHorizontal: Spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: isDarkMode ? '#1E3A8A' : '#DBEAFE',
    },
    safetyIconWrap: {
      marginRight: Spacing.xs + 2,
    },
    safetyText: {
      ...Typography.tiny,
      fontSize: 11,
      color: isDarkMode ? '#93C5FD' : '#1E40AF',
      flex: 1,
      lineHeight: 15,
    },
    safetyBold: {
      fontWeight: '700',
    },
    listContent: {
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.lg,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      backgroundColor: theme.surface,
      borderTopWidth: 1,
      borderTopColor: theme.border,
      ...Shadows.card,
    },
    textInput: {
      flex: 1,
      minHeight: 40,
      maxHeight: 100,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: BorderRadius.xl,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.sm,
      ...Typography.body,
      color: theme.textPrimary,
    },
    sendButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: Colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: Spacing.sm,
      marginBottom: 1,
      ...Shadows.subtle,
    },
    sendButtonDisabled: {
      backgroundColor: isDarkMode ? '#334155' : Colors.borderDark,
      opacity: 0.6,
    },
    sendButtonIcon: {
      fontSize: 18,
    },
  });
