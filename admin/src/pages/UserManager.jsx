import { useState } from 'react';
import UserManageTab from '../components/user/UserManageTab.jsx';
import UserStatsTab from '../components/user/UserStatsTab.jsx';

const TABS = [
  { id: 'manage', label: 'Quản lý' },
  { id: 'stats', label: 'Thống kê' },
];

export default function UserManager() {
  const [activeTab, setActiveTab] = useState('manage');

  return (
    <div className="space-y-3">
      {/* Header */}
      <div>
        <h1 className="text-base font-extrabold text-slate-900">
          Quản lý Người dùng
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Danh sách tài khoản người dùng & cấp điểm tích lũy.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={isActive}
              className={[
                'relative px-3 py-2 text-xs font-semibold transition-colors',
                isActive
                  ? 'text-pink-600'
                  : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              <span>{tab.label}</span>
              {isActive && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-pink-600" />
              )}
            </button>
          );
        })}
      </div>

      {/* Nội dung tab */}
      {activeTab === 'manage' ? <UserManageTab /> : <UserStatsTab />}
    </div>
  );
}
