import React from 'react';
import { Activity, Monitor, Moon, Smartphone, Sun } from 'lucide-react';
import type { TabKey } from './api/types';
import { AppProvider, useApp } from './context/AppContext';
import { ApiInspectorDrawer } from './components/ApiInspectorDrawer';
import { DashboardScreen } from './screens/DashboardScreen';
import { PlanScreen } from './screens/PlanScreen';
import { CameraScreen } from './screens/CameraScreen';
import { ChatScreen } from './screens/ChatScreen';
import { ProfileScreen } from './screens/ProfileScreen';

const TABS: { key: TabKey; label: string; icon: string; isSpecial?: boolean }[] = [
  { key: 'dashboard', label: 'Özet', icon: '📊' },
  { key: 'plan', label: 'Plan', icon: '🥗' },
  { key: 'camera', label: 'Kamera', icon: '📸', isSpecial: true },
  { key: 'chat', label: 'Danışman', icon: '💬' },
  { key: 'profile', label: 'Profil', icon: '👤' },
];

const TITLES: Record<TabKey, string> = {
  dashboard: 'DietAI Günlük',
  plan: 'Plan & Değişim',
  camera: 'Akıllı Tarayıcı',
  chat: 'Diyetisyen AI',
  profile: 'Profil & Hedefler',
};

const Shell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    isDarkMode,
    toggleDarkMode,
    phoneFrame,
    togglePhoneFrame,
    setInspectorOpen,
    telemetry,
  } = useApp();

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-[#0B0F19] text-[#0F172A] dark:text-[#F8FAFC] transition-colors flex flex-col items-center">
      <div
        className={`w-full flex flex-col min-h-dvh transition-all ${
          phoneFrame
            ? 'max-w-[430px] md:my-4 md:min-h-[calc(100dvh-2rem)] md:rounded-[38px] md:border-[6px] md:border-slate-800 md:shadow-2xl overflow-hidden bg-[#F8FAFC] dark:bg-[#0B0F19]'
            : 'max-w-4xl'
        }`}
      >
        {/* Top Mobile-Style Header */}
        <header className="sticky top-0 z-30 backdrop-blur-md bg-white/85 dark:bg-[#111827]/85 border-b border-[#E2E8F0] dark:border-[#1F2937] px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img src="/app/icon.png" alt="DietAI" className="w-8 h-8 rounded-xl shadow-xs" />
            <div>
              <h1 className="text-sm font-extrabold leading-tight">{TITLES[activeTab]}</h1>
              <p className="text-[10px] font-semibold text-emerald-500">Live Backend • /api/v1</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={togglePhoneFrame}
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 text-[11px] font-bold hover:text-emerald-500 transition"
              title="iPhone / Geniş ekran görünümü değiştir"
            >
              {phoneFrame ? <Monitor className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
              {phoneFrame ? 'Geniş' : 'iPhone'}
            </button>

            <button
              onClick={() => setInspectorOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:text-emerald-500 transition"
              title="Canlı HTTP API loglarını aç"
            >
              <Activity className="w-3.5 h-3.5 text-emerald-500" />
              API
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px]">
                {telemetry.length}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Tema değiştir"
              className="p-2 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:text-emerald-500 transition"
              title="Tema değiştir"
            >
              {isDarkMode ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </header>

        {/* Main Screen Body */}
        <main className="flex-1 px-4 pt-4 pb-24">
          {activeTab === 'dashboard' && <DashboardScreen />}
          {activeTab === 'plan' && <PlanScreen />}
          {activeTab === 'camera' && <CameraScreen />}
          {activeTab === 'chat' && <ChatScreen />}
          {activeTab === 'profile' && <ProfileScreen />}
        </main>

        {/* Bottom Floating Mobile TabBar (1:1 match with mobile/src/components/common/TabBar.tsx) */}
        <nav
          aria-label="Ana menü"
          className={`fixed bottom-0 z-30 w-full ${
            phoneFrame ? 'max-w-[418px] md:sticky' : 'max-w-4xl'
          } backdrop-blur-xl bg-white/85 dark:bg-[#111827]/85 border-t border-[#E2E8F0] dark:border-[#1F2937] px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around`}
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            if (tab.isSpecial) {
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className="flex-1 flex flex-col items-center -mt-6 group"
                >
                  <span
                    className={`w-13 h-13 rounded-full flex items-center justify-center text-2xl border-[3px] border-white dark:border-[#151D2F] shadow-lg transition-transform ${
                      isActive
                        ? 'bg-[#059669] scale-105'
                        : 'bg-[#10B981] group-hover:scale-105'
                    }`}
                  >
                    {tab.icon}
                  </span>
                  <span
                    className={`text-[10px] mt-1 ${
                      isActive
                        ? 'text-[#10B981] font-extrabold'
                        : 'text-[#94A3B8] dark:text-[#64748B] font-semibold'
                    }`}
                  >
                    {tab.label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className="flex-1 flex flex-col items-center py-0.5 transition"
              >
                <span
                  className={`px-2.5 py-1 rounded-xl text-xl leading-none transition ${
                    isActive ? 'bg-emerald-500/15' : ''
                  }`}
                >
                  {tab.icon}
                </span>
                <span
                  className={`text-[10px] mt-1 ${
                    isActive
                      ? 'text-[#059669] dark:text-[#10B981] font-extrabold'
                      : 'text-[#94A3B8] dark:text-[#64748B] font-semibold'
                  }`}
                >
                  {tab.label}
                </span>
                {isActive && <span className="w-1 h-1 rounded-full bg-[#10B981] mt-0.5" />}
              </button>
            );
          })}
        </nav>
      </div>

      <ApiInspectorDrawer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
