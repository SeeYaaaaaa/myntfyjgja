import { CalendarClock, LayoutDashboard, MessageCircle, Settings, Users } from 'lucide-react';
import type { TabKey } from '../types/chat';

interface BottomTabBarProps {
  activeTab: TabKey;
  unreadChatsTotal: number;
  onDutyActiveCount: number;
  onSelectTab: (tab: TabKey) => void;
}

const TABS: { key: TabKey; label: string; index: number }[] = [
  { key: 'chat', label: 'Chat', index: 0 },
  { key: 'contacts', label: 'Kontak', index: 1 },
  { key: 'dashboard', label: 'Dashboard', index: 2 },
  { key: 'schedule', label: 'Schedule', index: 3 },
  { key: 'settings', label: 'Setting', index: 4 },
];

export function BottomTabBar({
  activeTab,
  unreadChatsTotal,
  onDutyActiveCount,
  onSelectTab,
}: BottomTabBarProps) {
  const activeIndex = TABS.find((t) => t.key === activeTab)?.index ?? 0;

  return (
    <nav id="ios27TabBar" className="ios27-tabbar" aria-label="Navigasi Utama">
      <div
        className="ios27-tab-indicator"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
      />
      {TABS.map((tab) => {
        const isActive = activeTab === tab.key;
        const badgeCount =
          tab.key === 'chat'
            ? unreadChatsTotal
            : tab.key === 'schedule'
              ? onDutyActiveCount
              : 0;

        return (
          <button
            key={tab.key}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            aria-label={tab.key === 'schedule' ? 'Schedule Agent On Duty' : tab.label}
            className={`ios27-tab-btn cursor-pointer ${isActive ? 'active' : ''}`}
            onClick={() => onSelectTab(tab.key)}
          >
            <div className="relative flex items-center justify-center">
              {tab.key === 'chat' && <MessageCircle className="w-5 h-5" />}
              {tab.key === 'contacts' && <Users className="w-5 h-5" />}
              {tab.key === 'dashboard' && <LayoutDashboard className="w-5 h-5" />}
              {tab.key === 'schedule' && <CalendarClock className="w-5 h-5" />}
              {tab.key === 'settings' && <Settings className="w-5 h-5" />}
              {badgeCount > 0 && (
                <span
                  className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-white text-[9px] font-bold flex items-center justify-center shadow ${
                    tab.key === 'schedule' ? 'bg-emerald-600' : 'bg-red-500'
                  }`}
                >
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-full">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
