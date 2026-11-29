/**
 * Modal drill-down — danh sách người dùng chi tiết cho 1 chỉ số trong 1 kỳ.
 *
 * Mở khi admin click vào 1 cột của biểu đồ "Hành trình người dùng".
 * Click vào 1 dòng → mở `UserDetailModal` (chi tiết đầy đủ của user đó).
 */
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { fetchUserActivityUsers } from '../../services/userApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { XIcon, SearchIcon } from '../icons.jsx';
import { useNotification } from '../../store/notificationStore.js';
import UserDetailModal from '../UserDetailModal.jsx';

/** Nhãn + màu của 3 chỉ số. */
const METRIC_META = {
  register: {
    label: 'Đăng ký tài khoản',
    color: 'bg-pink-100 text-pink-700',
    dot: '#E60067',
  },
  login: {
    label: 'Đăng nhập lần cuối',
    color: 'bg-teal-100 text-teal-700',
    dot: '#0D9488',
  },
  learn: {
    label: 'Quay lại trang học',
    color: 'bg-amber-100 text-amber-700',
    dot: '#F59E0B',
  },
};

/** Định dạng chuỗi kỳ cho dễ đọc. */
function formatPeriod(period, granularity) {
  if (!period) return '';
  if (granularity === 'day') {
    const d = new Date(`${period}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return period;
    return d.toLocaleDateString('vi-VN', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (granularity === 'month') {
    const [y, m] = period.split('-');
    const d = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
    if (Number.isNaN(d.getTime())) return period;
    return d.toLocaleDateString('vi-VN', {
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return period;
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function UserActivityModal({ metric, period, granularity, onClose }) {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const { notify } = useNotification();

  const meta = METRIC_META[metric] || METRIC_META.register;

  const load = useCallback(async () => {
    if (!metric || !period) return;
    setLoading(true);
    try {
      const res = await fetchUserActivityUsers({
        metric,
        granularity,
        period,
        page,
        limit,
        search,
      });
      setItems(res.items);
      setTotalPages(res.totalPages);
      setTotal(res.total);
    } catch (err) {
      const msg = err?.response?.data?.error || 'Không tải được danh sách người dùng.';
      notify({ type: 'error', title: 'Tải dữ liệu thất bại', message: msg });
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [metric, granularity, period, page, limit, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  // Đóng bằng phím Esc + khoá scroll nền khi modal mở.
  useEffect(() => {
    if (!metric || !period) return undefined;
    const onKey = (e) => {
      // Modal chi tiết user đang mở → để modal con tự xử lý phím Esc.
      if (e.key === 'Escape' && !selectedUser) onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [metric, period, onClose, selectedUser]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  if (!metric || !period) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="user-activity-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-activity-title"
          className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.97 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start gap-3 border-b border-slate-200 bg-gradient-to-br from-pink-50 via-white to-slate-50 p-4">
            <div className="min-w-0 flex-1">
              <h2
                id="user-activity-title"
                className="flex items-center gap-2 text-base font-extrabold text-slate-900"
              >
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: meta.dot }}
                  aria-hidden="true"
                />
                <span className="truncate">{meta.label}</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Kỳ {formatPeriod(period, granularity)} ·{' '}
                <span className="font-bold text-slate-800">
                  {total.toLocaleString('vi-VN')} người
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
            >
              <XIcon aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          {/* Thanh tìm kiếm */}
          <div className="border-b border-slate-100 bg-white px-4 py-2.5">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="flex flex-1 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 focus-within:border-pink-300">
                <SearchIcon aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm theo tên hoặc SĐT…"
                  className="flex-1 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-pink-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-pink-700"
              >
                Tìm
              </button>
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setPage(1);
                  }}
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Xoá lọc
                </button>
              )}
            </form>
          </div>

          {/* Bảng */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center">
                <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-pink-500" />
                <p className="mt-2 text-xs text-slate-500">Đang tải…</p>
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Không có người dùng nào trong kỳ này.
              </div>
            ) : (
              <table className="w-full">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                      Người dùng
                    </th>
                    <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                      SĐT
                    </th>
                    {metric === 'register' && (
                      <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                        Ngày đăng ký
                      </th>
                    )}
                    {metric === 'login' && (
                      <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                        Đăng nhập lần cuối
                      </th>
                    )}
                    {metric === 'learn' && (
                      <>
                        <th className="px-3 py-2 text-center text-[11px] font-bold uppercase text-slate-700">
                          Lượt xem
                        </th>
                        <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                          Khóa học đã xem
                        </th>
                        <th className="px-3 py-2 text-left text-[11px] font-bold uppercase text-slate-700">
                          Xem lần cuối
                        </th>
                      </>
                    )}
                    <th className="px-3 py-2 text-center text-[11px] font-bold uppercase text-slate-700">
                      Trạng thái
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((u) => {
                    const displayName = u.name || u.phone || '—';
                    return (
                      <tr
                        key={u._id}
                        onClick={() => setSelectedUser(u)}
                        className="cursor-pointer transition-colors hover:bg-pink-50/40"
                      >
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            {u.avatar ? (
                              <img
                                src={resolveImageUrl(u.avatar)}
                                alt=""
                                className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">
                                {displayName.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {displayName}
                              </p>
                              {u.role === 'admin' && (
                                <span className="rounded-full bg-pink-100 px-1.5 py-0.5 text-[9px] font-bold text-pink-700">
                                  Admin
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[11px] font-mono text-slate-700">
                          {u.phone}
                        </td>
                        {metric === 'register' && (
                          <td className="px-3 py-2 text-[11px] text-slate-600">
                            {formatDateTime(u.createdAt)}
                          </td>
                        )}
                        {metric === 'login' && (
                          <td className="px-3 py-2 text-[11px] text-slate-600">
                            {formatDateTime(u.lastLoginAt)}
                          </td>
                        )}
                        {metric === 'learn' && (
                          <>
                            <td className="px-3 py-2 text-center text-xs font-bold text-amber-700">
                              {u.visits || 0}
                            </td>
                            <td className="max-w-[220px] px-3 py-2 text-[11px] text-slate-600">
                              {u.courses?.length ? (
                                <ul className="space-y-0.5">
                                  {u.courses.slice(0, 3).map((c) => (
                                    <li key={c.courseId} className="truncate">
                                      {c.title}
                                    </li>
                                  ))}
                                  {u.courses.length > 3 && (
                                    <li className="text-[10px] text-slate-400">
                                      +{u.courses.length - 3} khóa khác
                                    </li>
                                  )}
                                </ul>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-slate-600">
                              {formatDateTime(u.lastVisitAt)}
                            </td>
                          </>
                        )}
                        <td className="px-3 py-2 text-center">
                          {u.isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                              Disabled
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Footer + phân trang */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
            <span className="text-[11px] text-slate-500">
              {total.toLocaleString('vi-VN')} người · Trang {page} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              {totalPages > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1 || loading}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ← Trước
                  </button>
                  <span className="rounded-md bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages || loading}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Sau →
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-pink-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-pink-700"
              >
                Đóng
              </button>
            </div>
          </div>
        </motion.div>

        {/* Modal chi tiết user (mở đè lên modal drill-down).
            Chặn sự kiện click nổi lên để không đóng nhầm modal drill-down. */}
        <div onClick={(e) => e.stopPropagation()}>
          <UserDetailModal
            user={selectedUser}
            onClose={() => setSelectedUser(null)}
          />
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
