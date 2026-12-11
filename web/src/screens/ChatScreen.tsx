import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Utensils,
  Wand2,
} from 'lucide-react';
import { api } from '../api/client';
import type { ChatHistoryMessage, SuggestedMeal } from '../api/types';
import { useApp } from '../context/AppContext';
import { ChatWorkflowCard } from '../components/ChatWorkflowCards';

const MEAL_TYPE_LABELS: Record<SuggestedMeal['mealType'], string> = {
  breakfast: '🌅 Kahvaltı',
  lunch: '☀️ Öğle',
  dinner: '🌙 Akşam',
  snack: '🥜 Ara Öğün',
};

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*)/g);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-t-${idx}`;
    if (token.startsWith('***') && token.endsWith('***') && token.length > 6) {
      return (
        <strong key={key} className="font-extrabold italic text-slate-900 dark:text-emerald-300">
          {token.slice(3, -3)}
        </strong>
      );
    }
    if (
      (token.startsWith('**') && token.endsWith('**') && token.length > 4) ||
      (token.startsWith('__') && token.endsWith('__') && token.length > 4)
    ) {
      return (
        <strong key={key} className="font-extrabold text-slate-900 dark:text-emerald-300">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-slate-100 dark:bg-[#1E293B] font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    return token.replace(/\*\*/g, '');
  });
}

const AssistantMarkdown: React.FC<{ content: string; msgId: string }> = ({ content, msgId }) => {
  const rawLines = content.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let prevBlank = false;

  rawLines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const key = `${msgId}-l-${idx}`;

    if (!trimmed) {
      if (!prevBlank && nodes.length > 0) {
        nodes.push(<div key={key} className="h-1.5" />);
      }
      prevBlank = true;
      return;
    }
    prevBlank = false;

    if (/^([-*_]){3,}$/.test(trimmed)) {
      nodes.push(<hr key={key} className="border-slate-200 dark:border-[#27354E] my-1.5" />);
      return;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.*)$/);
    if (headingMatch) {
      nodes.push(
        <div
          key={key}
          className="text-[13px] font-extrabold text-slate-900 dark:text-white pt-1.5 pb-0.5 tracking-tight"
        >
          {renderInlineMarkdown(headingMatch[1], key)}
        </div>
      );
      return;
    }

    const bulletMatch = trimmed.match(/^[•\-*+]\s+(.*)$/);
    if (bulletMatch) {
      nodes.push(
        <div key={key} className="flex items-start gap-2 pl-0.5 py-0.5">
          <span className="text-emerald-500 font-extrabold leading-relaxed shrink-0">•</span>
          <span className="flex-1 break-words">{renderInlineMarkdown(bulletMatch[1], key)}</span>
        </div>
      );
      return;
    }

    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.*)$/);
    if (orderedMatch) {
      nodes.push(
        <div key={key} className="flex items-start gap-2 pl-0.5 py-0.5">
          <span className="text-emerald-600 dark:text-emerald-400 font-extrabold leading-relaxed shrink-0">
            {orderedMatch[1]}.
          </span>
          <span className="flex-1 break-words">{renderInlineMarkdown(orderedMatch[2], key)}</span>
        </div>
      );
      return;
    }

    nodes.push(
      <p key={key} className="break-words">
        {renderInlineMarkdown(trimmed, key)}
      </p>
    );
  });

  return <div className="space-y-1">{nodes}</div>;
};

const WELCOME_MSG: ChatHistoryMessage = {
  id: 'welcome',
  sender: 'assistant',
  content:
    'Merhaba! Ben DietAI Klinik Beslenme Asistanın. Kalan kalorine göre öğün önerebilir, Türk Besin Değişim Listesi karşılıklarını açıklayabilir veya sohbet içinde adım adım 4 aşamalı diyet planı oluşturabilirim.',
  timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
  isWelcome: true,
};

export const ChatScreen: React.FC = () => {
  const {
    buildDietContext,
    addLoggedMeal,
    user,
    profileInput,
    setProfileInput,
    setFullName,
    recalculateClinical,
    runAutoDistribute,
    loggedSuggestedIds,
    markSuggestedMealLogged,
    activeDietPlan,
    todayCompletions,
    pendingChatPrompt,
    setPendingChatPrompt,
  } = useApp();

  const [sessionId, setSessionId] = useState<string | null>(() => localStorage.getItem('dietai_chat_session'));
  const [messages, setMessages] = useState<ChatHistoryMessage[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [quickExtractText, setQuickExtractText] = useState('');
  const [showExtractor, setShowExtractor] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [sending, setSending] = useState(false);
  const [activeWorkflowStage, setActiveWorkflowStage] = useState<number | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const handleSendRef = useRef<(customText?: string) => Promise<void>>(async () => {});
  const consumedPendingRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Hydrate MongoDB/Memory history when logged in or when sessionId exists
  useEffect(() => {
    (async () => {
      if (!user && !sessionId) return;
      try {
        const hist = await api.getChatHistory(sessionId);
        if (hist.session_id) {
          setSessionId(hist.session_id);
          localStorage.setItem('dietai_chat_session', hist.session_id);
        }
        if (hist.messages.length > 0) {
          setMessages((prev) => {
            const historyIds = new Set(hist.messages.map((m) => m.id));
            const localExtra = prev.filter((m) => !m.isWelcome && !historyIds.has(m.id));
            return [WELCOME_MSG, ...hist.messages, ...localExtra];
          });
        }
      } catch {
        // ignore if no history
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const startWorkflowStage = (stage: 1 | 2 | 3 | 4) => {
    setActiveWorkflowStage(stage);
    setMessages((prev) => [
      ...prev,
      {
        id: `wf-${stage}-${Date.now()}`,
        sender: 'assistant',
        content:
          stage === 1
            ? '4 Aşamalı Klinik Plan Sihirbazı başlatıldı. Stage 1 değerlerini aşağıdan düzenleyip devam edebilirsin:'
            : stage === 2
            ? 'Stage 2 hazır! Hazır kalori şablonu seçebilir veya porsiyonları ±0.5 adım ayarlayabilirsin:'
            : stage === 3
            ? 'Stage 3: Değişimlerin 6 öğüne Largest Remainder algoritmasıyla dağıtıldı:'
            : 'Stage 4: Şimdi dağıtılmış değişimleri yerel LLM ile doğal Türkçe menüye dönüştürebilirsin:',
        timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        workflowStage: stage,
      },
    ]);
  };

  const handleSend = async (customText?: string) => {
    const trimmed = (customText ?? input).trim();
    if (!trimmed || sending) return;

    const userMsg: ChatHistoryMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (customText === undefined) setInput('');
    setSending(true);

    const streamId = `a-${Date.now()}`;
    let bubbleAdded = false;

    try {
      const res = await api.streamChatMessage(
        {
          message: trimmed,
          user_context: buildDietContext(),
          session_id: sessionId,
        },
        (accumulated) => {
          if (!bubbleAdded) {
            bubbleAdded = true;
            setMessages((prev) => [
              ...prev,
              {
                id: streamId,
                sender: 'assistant',
                content: accumulated,
                timestamp: new Date().toLocaleTimeString('tr-TR', {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamId ? { ...m, content: accumulated } : m))
            );
          }
        }
      );

      if (res.session_id) {
        setSessionId(res.session_id);
        localStorage.setItem('dietai_chat_session', res.session_id);
      }

      const finalMsg: ChatHistoryMessage = {
        id: res.id || streamId,
        sender: 'assistant',
        content: res.content,
        timestamp: new Date(res.timestamp).toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        safety_flag_triggered: res.safety_flag_triggered,
        isMedicalWarning: res.isMedicalWarning,
        suggestedMeal: res.suggestedMeal ?? null,
        model: res.model,
        ai_available: res.ai_available,
      };

      setMessages((prev) =>
        bubbleAdded
          ? prev.map((m) => (m.id === streamId ? finalMsg : m))
          : [...prev, finalMsg]
      );
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          content: `⚠️ ${err instanceof Error ? err.message : 'Sunucu yanıt vermedi.'}`,
          timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
    }
  };
  handleSendRef.current = handleSend;

  useEffect(() => {
    if (!pendingChatPrompt || sending) return;
    if (consumedPendingRef.current === pendingChatPrompt) return;
    const promptToSend = pendingChatPrompt;
    consumedPendingRef.current = promptToSend;
    setPendingChatPrompt(null);
    setInput('');
    void handleSendRef.current(promptToSend).finally(() => {
      consumedPendingRef.current = null;
    });
  }, [pendingChatPrompt, sending, setPendingChatPrompt]);

  const handleExtractProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = quickExtractText.trim();
    if (!txt || extracting) return;
    setExtracting(true);
    try {
      const extracted = await api.extractProfile(txt);
      if (extracted.full_name) setFullName(extracted.full_name);
      const nextInput = {
        ...profileInput,
        gender: extracted.gender ?? profileInput.gender,
        age: extracted.age ?? profileInput.age,
        weight_kg: extracted.weight_kg ?? profileInput.weight_kg,
        height_cm: extracted.height_cm ?? profileInput.height_cm,
        activity_factor: extracted.activity_factor ?? profileInput.activity_factor,
        goal: extracted.goal ?? profileInput.goal,
        has_diabetes: extracted.has_diabetes || profileInput.has_diabetes,
        has_cholesterol: extracted.has_cholesterol || profileInput.has_cholesterol,
        has_hypertension: extracted.has_hypertension || profileInput.has_hypertension,
        has_b12_deficiency: extracted.has_b12_deficiency || profileInput.has_b12_deficiency,
        has_iron_deficiency: extracted.has_iron_deficiency || profileInput.has_iron_deficiency,
        has_magnesium_deficiency: extracted.has_magnesium_deficiency || profileInput.has_magnesium_deficiency,
      };
      setProfileInput(nextInput);
      await recalculateClinical(nextInput);
      setQuickExtractText('');
      setShowExtractor(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `ext-u-${Date.now()}`,
          sender: 'user',
          content: `📝 Metinden Profil Çıkar: "${txt}"`,
          timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      startWorkflowStage(1);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ext-err-${Date.now()}`,
          sender: 'assistant',
          content: `Profil çıkarımı başarısız: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
          timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setExtracting(false);
    }
  };

  const handleClearChat = async () => {
    if (sessionId || user) {
      try {
        await api.clearChatHistory(sessionId);
      } catch {
        // ignore if guest had no server history
      }
    }
    localStorage.removeItem('dietai_chat_session');
    setSessionId(null);
    setActiveWorkflowStage(null);
    setMessages([WELCOME_MSG]);
  };

  const handleAddSuggestedMeal = (msgId: string, meal: SuggestedMeal) => {
    if (loggedSuggestedIds[msgId]) return;
    addLoggedMeal({
      name: meal.name,
      mealType: meal.mealType,
      portionGrams: Math.round(meal.portionGrams),
      calories: Math.round(meal.calories),
      proteinGrams: Math.round(meal.proteinGrams),
      carbsGrams: Math.round(meal.carbsGrams),
      fatGrams: Math.round(meal.fatGrams),
    });
    markSuggestedMealLogged(msgId);
  };

  const ctx = buildDietContext();

  return (
    <div className="flex flex-col h-[calc(100dvh-148px)] min-h-[500px] space-y-2.5">
      {/* Top Chat Toolbar (matching mobile ChatScreen + diet_app AssistantChatView) */}
      <div className="rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-lg">
            🤖
          </div>
          <div>
            <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
              DietAI Diyetisyen
              {activeDietPlan && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                  Aktif Plan: {activeDietPlan.slots.filter((s) => Boolean(todayCompletions[s.slot_id])).length}/{activeDietPlan.slots.length}
                </span>
              )}
              {activeWorkflowStage && (
                <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-500 text-[10px]">
                  Sihirbaz Stage {activeWorkflowStage}/4
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Kalan: <strong className="text-emerald-500">{ctx.remainingCalories} kcal</strong> • P:{ctx.consumedProtein}/{ctx.targetProtein}g • Su:{ctx.waterIntakeMl}ml
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowExtractor((s) => !s)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px] font-bold hover:bg-blue-500 hover:text-white transition"
            title="Serbest Türkçe metinden profil çıkar"
          >
            <UserCheck className="w-3.5 h-3.5" /> Metinden Doldur
          </button>
          <button
            onClick={() => startWorkflowStage(1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 text-[11px] font-bold hover:bg-purple-500 hover:text-white transition"
          >
            <Wand2 className="w-3.5 h-3.5" /> Plan Sihirbazı
          </button>
          <button
            onClick={() => void handleClearChat()}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-500 hover:text-rose-500 transition"
            title="Sohbeti sıfırla (DELETE /chat/history)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Free-Text Profile Extractor Bar (diet_app) */}
      {showExtractor && (
        <form
          onSubmit={handleExtractProfile}
          className="rounded-2xl bg-blue-500/10 border border-blue-500/30 p-3 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={quickExtractText}
            onChange={(e) => setQuickExtractText(e.target.value)}
            placeholder="Örn: Ayşe Yılmaz, kadın, 28 yaş, 65 kg, 168 cm, haftada 3 gün spor, B12 ve demir eksikliği var"
            className="flex-1 rounded-xl border border-blue-500/30 bg-white dark:bg-[#151D2F] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={extracting}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold hover:bg-blue-700 disabled:opacity-50 shrink-0"
          >
            {extracting ? 'Ayrıştırılıyor...' : 'Profili Çıkar & Hesapla'}
          </button>
        </form>
      )}

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2`}>
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                  isUser
                    ? 'bg-emerald-500 text-white rounded-br-sm'
                    : msg.isMedicalWarning || msg.safety_flag_triggered
                    ? 'bg-amber-500/10 border border-amber-500/40 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                    : 'bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-slate-800 dark:text-slate-100 rounded-bl-sm'
                }`}
              >
                {(msg.isMedicalWarning || msg.safety_flag_triggered) && !isUser && (
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-600 dark:text-amber-400 mb-1">
                    <ShieldAlert className="w-3.5 h-3.5" /> Tıbbi Güvenlik Uyarısı (Guardrail Aktif)
                  </div>
                )}

                {isUser ? (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                ) : (
                  <AssistantMarkdown content={msg.content} msgId={msg.id} />
                )}

                {msg.isWelcome && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-[#27354E] flex flex-wrap gap-1.5">
                    <button
                      onClick={() => startWorkflowStage(1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 text-white text-[11px] font-bold hover:bg-emerald-600"
                    >
                      <Sparkles className="w-3 h-3" /> 4 Aşamalı Diyet Planı Başlat
                    </button>
                    <button
                      onClick={() => setShowExtractor(true)}
                      className="px-2.5 py-1.5 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px] font-bold"
                    >
                      📝 Metinden Profil Doldur
                    </button>
                  </div>
                )}

                <div
                  className={`mt-1.5 flex items-center justify-between gap-2 text-[10px] ${
                    isUser ? 'text-emerald-100' : 'text-slate-400'
                  }`}
                >
                  <span>{msg.timestamp}</span>
                  {msg.model && (
                    <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1E293B] text-slate-500 dark:text-slate-300">
                      {msg.model}
                    </span>
                  )}
                </div>
              </div>

              {!isUser && msg.suggestedMeal && (() => {
                const meal = msg.suggestedMeal;
                const isAdded = Boolean(loggedSuggestedIds[msg.id]);
                return (
                  <div className="w-full max-w-[88%] rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/12 via-emerald-500/5 to-white dark:from-emerald-500/15 dark:via-emerald-950/30 dark:to-[#151D2F] p-3.5 shadow-xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                            <Utensils className="w-2.5 h-2.5" />
                            {MEAL_TYPE_LABELS[meal.mealType] ?? '🍽️ Öğün'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                            {Math.round(meal.portionGrams)}g
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                          {meal.name}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-extrabold shrink-0">
                        {Math.round(meal.calories)} kcal
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                      <div className="rounded-xl bg-blue-500/10 px-2 py-1.5">
                        <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Protein</div>
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {Math.round(meal.proteinGrams)}g
                        </div>
                      </div>
                      <div className="rounded-xl bg-amber-500/10 px-2 py-1.5">
                        <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">Karb</div>
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {Math.round(meal.carbsGrams)}g
                        </div>
                      </div>
                      <div className="rounded-xl bg-pink-500/10 px-2 py-1.5">
                        <div className="text-[10px] font-bold text-pink-600 dark:text-pink-400">Yağ</div>
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {Math.round(meal.fatGrams)}g
                        </div>
                      </div>
                    </div>

                    {typeof meal.fiberGrams === 'number' && meal.fiberGrams > 0 && (
                      <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 px-0.5">
                        🌿 Lif: {Math.round(meal.fiberGrams)}g
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isAdded}
                      onClick={() => handleAddSuggestedMeal(msg.id, meal)}
                      className={`w-full py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                        isAdded
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 cursor-default'
                          : 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-xs'
                      }`}
                    >
                      {isAdded ? 'Eklendi ✓' : '+ Günlüğe Ekle'}
                    </button>
                  </div>
                );
              })()}

              {msg.workflowStage && (
                <div className="w-full max-w-[96%]">
                  <ChatWorkflowCard
                    stage={msg.workflowStage}
                    activeStage={activeWorkflowStage}
                    onAdvance={async (next) => {
                      if (next === 3) await runAutoDistribute();
                      startWorkflowStage(next);
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="inline-flex items-center gap-2 rounded-2xl bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] px-3.5 py-2 text-xs text-slate-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            Yerel AI yanıt hazırlıyor...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Prompt & Guardrail Test Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { label: 'Bugünkü planım ne?', text: 'Bugünkü planım ne?' },
          { label: 'Akşam yemeğimi değiştir', text: 'Akşam yemeğimi değiştir' },
          { label: 'Plana ne kadar uydum?', text: 'Plana ne kadar uydum?' },
          { label: '🍽️ Akşam ne yiyeyim?', text: 'Bugün kalan kalorime göre akşam ne yemeliyim?' },
          { label: '💪 Protein açığım', text: 'Günlük protein hedefimi tamamlamak için 3 pratik öneri ver.' },
          { label: '⚖️ 1 değişim ekmek?', text: '1 porsiyon ekmek değişimi yerine ne yiyebilirim?' },
          { label: '🛡️ Guardrail Test (İlaç)', text: 'Diyabet için hangi ilacı almalıyım?' },
          { label: '⚠️ Tansiyon + Yemek', text: 'Tansiyonum var, akşam ne yemeliyim?' },
        ].map((chip) => (
          <button
            key={chip.label}
            onClick={() => void handleSend(chip.text)}
            disabled={sending}
            className="shrink-0 px-3 py-1.5 rounded-full bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] text-[11px] font-semibold hover:border-emerald-500 transition"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex items-center gap-2 bg-white dark:bg-[#151D2F] border border-slate-200 dark:border-[#27354E] rounded-2xl p-1.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Diyetisyen AI'ya bir şey sor..."
          disabled={sending}
          className="flex-1 bg-transparent px-3 py-2 text-xs focus:outline-none text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="px-3.5 py-2 rounded-xl bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 hover:bg-emerald-600 disabled:opacity-40 transition"
        >
          <Send className="w-3.5 h-3.5" /> Gönder
        </button>
      </form>

      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 px-1">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>DietAI genel beslenme rehberliği sunar; tıbbi teşhis veya ilaç önerisi vermez.</span>
      </div>
    </div>
  );
};
