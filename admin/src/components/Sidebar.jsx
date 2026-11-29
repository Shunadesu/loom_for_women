import { NavLink } from 'react-router-dom';
import { ChevronLeftIcon, ChevronRightIcon } from './icons.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: '📊', end: true },
  { to: '/analytics', label: 'Thống kê', icon: '📈' },
  { to: '/showcase', label: 'Dashboard Showcase', icon: '🎯' },
  { to: '/heroes', label: 'Hero Banner', icon: '🖼️' },
  { to: '/logo', label: 'Logo', icon: '🎨' },
  { to: '/courses', label: 'Khóa học', icon: '📚' },
  { to: '/forum-posts', label: 'Diễn đàn', icon: '💬' },
  { to: '/users', label: 'Người dùng', icon: '👥' },
];

export default function Sidebar({ collapsed = false, onToggle }) {
  return (
    <aside
      className={`hidden shrink-0 border-r border-slate-200 bg-white py-3 transition-all duration-200 md:block ${
        collapsed ? 'w-14 px-1' : 'w-56 px-2'
      }`}
    >
      <nav className="space-y-1">
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? 'Mở rộng' : 'Thu gọn'}
          aria-label={collapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
          className={`flex w-full items-center rounded-md py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600 ${
            collapsed ? 'justify-center px-1' : 'gap-2 px-2'
          }`}
        >
          {collapsed ? (
            <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
          ) : (
            <>
              <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
              <span>Thu gọn</span>
            </>
          )}
        </button>

        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              `flex items-center rounded-md py-2 text-xs font-medium transition-colors ${
                collapsed ? 'justify-center px-1' : 'gap-2 px-2'
              } ${
                isActive
                  ? 'bg-pink-50 text-[#E60067]'
                  : 'text-slate-600 hover:bg-slate-50'
              }`
            }
          >
            <span className="text-base leading-none">{item.icon}</span>
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
