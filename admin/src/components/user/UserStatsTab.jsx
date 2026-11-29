/**
 * Tab "Thống kê" — dashboard biểu đồ người dùng.
 *
 * Gọi 1 lần `GET /admin/users/stats` cho mỗi kỳ (ngày / tháng / năm) và
 * render KPI + lưới biểu đồ.
 */
import { useEffect, useState } from 'react';
import { fetchUserStats, fetchUserActivity } from '../../services/userApi.js';
import { useNotification } from '../../store/notificationStore.js';
import KPICard from '../KPICard.jsx';
import {
  RegistrationsAreaChart,
  LoginsBarChart,
  TierPieChart,
  GenderPieChart,
  AgeGroupBarChart,
  LocationBarChart,
  PointTypePieChart,
  LearningActivityChart,
  TopUsersTable,
} from './UserStatsCharts.jsx';
import { UserJourneyChart } from './UserActivityCharts.jsx';
import UserActivityModal from './UserActivityModal.jsx';

const GRANULARITY_OPTIONS = [
  { value: 'day', label: 'Theo ngày' },
  { value: 'month', label: 'Theo tháng' },
  { value: 'year', label: 'Theo năm' },
];

const PERIOD_LABELS = {
  day: '30 ngày gần nhất',
  month: '12 tháng gần nhất',
  year: '3 năm gần nhất',
};

function StatsSkeleton() {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-7">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    </div>
  );
}

export default function UserStatsTab() {
  const [granularity, setGranularity] = useState('day');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  // Dữ liệu hành trình người dùng (đăng ký / đăng nhập lại / quay lại trang học)
  const [activity, setActivity] = useState(null);
  // Drill-down: { metric, period } — mở modal danh sách chi tiết.
  const [detail, setDetail] = useState(null);
  const { notify } = useNotification();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchUserStats({ granularity })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        notify({
          type: 'error',
          title: 'Tải thống kê thất bại',
          message: err?.response?.data?.error || 'Không tải được thống kê người dùng.',
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [granularity, notify]);

  // Gọi riêng để lỗi endpoint này không chặn phần thống kê còn lại.
  useEffect(() => {
    let cancelled = false;
    fetchUserActivity({ granularity })
      .then((res) => {
        if (!cancelled) setActivity(res);
      })
      .catch(() => {
        if (!cancelled) setActivity(null);
      });
    return () => {
      cancelled = true;
    };
  }, [granularity]);

  const totals = data?.totals || {};
  const showSkeleton = loading && !data;
  const showStale = loading && !!data;

  const kpis = [
    {
      id: 'totalUsers',
      label: 'Tổng người dùng',
      value: (totals.totalUsers || 0).toLocaleString('vi-VN'),
      iconType: 'users',
      iconColor: '[#E60067]',
      subtitle: `${(totals.disabledUsers || 0).toLocaleString('vi-VN')} đã khoá`,
    },
    {
      id: 'activeUsers',
      label: 'Đang hoạt động',
      value: (totals.activeUsers || 0).toLocaleString('vi-VN'),
      iconType: 'shield-check',
      iconColor: 'emerald-600',
    },
    {
      id: 'newUsersInRange',
      label: 'Đăng ký mới trong kỳ',
      value: (totals.newUsersInRange || 0).toLocaleString('vi-VN'),
      iconType: 'user-plus',
      iconColor: 'sky-600',
      subtitle: PERIOD_LABELS[granularity],
    },
    {
      id: 'activeInRange',
      label: 'Đăng nhập trong kỳ',
      value: (totals.activeInRange || 0).toLocaleString('vi-VN'),
      iconType: 'eye',
      iconColor: 'teal-600',
      subtitle: 'Theo mốc đăng nhập gần nhất',
    },
    {
      id: 'learningInRange',
      label: 'Quay lại trang học trong kỳ',
      value: (activity?.totals?.learning || 0).toLocaleString('vi-VN'),
      iconType: 'book',
      iconColor: 'amber-600',
      subtitle: 'Người đã đăng nhập mở trang khóa học',
    },
    {
      id: 'avgPoints',
      label: 'Điểm trung bình',
      value: Math.round(totals.avgPoints || 0).toLocaleString('vi-VN'),
      iconType: 'award',
      iconColor: 'amber-600',
    },
    {
      id: 'totalPoints',
      label: 'Tổng điểm tích lũy',
      value: (totals.totalPoints || 0).toLocaleString('vi-VN'),
      iconType: 'sparkles',
      iconColor: 'orange-600',
    },
  ];

  return (
    <div className="space-y-3">
      {/* Thanh chọn kỳ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {GRANULARITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setGranularity(opt.value)}
              disabled={loading}
              aria-pressed={granularity === opt.value}
              className={[
                'rounded-md px-2.5 py-1 text-[11px] font-bold transition',
                granularity === opt.value
                  ? 'bg-primary-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50',
                loading ? 'cursor-wait opacity-60' : '',
              ].join(' ')}
            >
              {opt.label}
            </button>
          ))}
          {showStale && (
            <span
              role="status"
              aria-label="Đang cập nhật dữ liệu"
              className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-pink-500"
            />
          )}
        </div>
        {data?.range && (
          <span className="text-[11px] text-slate-500">
            {new Date(data.range.from).toLocaleDateString('vi-VN')} —{' '}
            {new Date(data.range.to).toLocaleDateString('vi-VN')}
          </span>
        )}
      </div>

      {showSkeleton ? (
        <StatsSkeleton />
      ) : (
        <div className={showStale ? 'opacity-60 transition-opacity' : ''}>
          {/* KPI */}
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-7">
            {kpis.map((kpi) => (
              <KPICard
                key={kpi.id}
                label={kpi.label}
                value={kpi.value}
                subtitle={kpi.subtitle}
                iconType={kpi.iconType}
                iconColor={kpi.iconColor}
              />
            ))}
          </div>

          {/* Biểu đồ hành trình người dùng (3 chỉ số, click để xem chi tiết) */}
          <div className="mb-3">
            <UserJourneyChart
              data={activity?.periods || []}
              onSelect={(metric, period) => setDetail({ metric, period })}
            />
          </div>

          {/* Biểu đồ theo kỳ */}
          <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <RegistrationsAreaChart
              data={data?.registrationsByPeriod || []}
              onSelect={(metric, period) => setDetail({ metric, period })}
            />
            <LoginsBarChart
              data={data?.loginsByPeriod || []}
              onSelect={(metric, period) => setDetail({ metric, period })}
            />
          </div>

          {/* Phân bổ nhân khẩu học & cấp điểm */}
          <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
            <TierPieChart data={data?.byTier || []} />
            <GenderPieChart data={data?.byGender || []} />
            <AgeGroupBarChart data={data?.byAgeGroup || []} />
          </div>

          {/* Khu vực, nguồn điểm, hoạt động học tập */}
          <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
            <LocationBarChart data={data?.byLocation || []} />
            <PointTypePieChart data={data?.byPointType || []} />
            <LearningActivityChart data={data?.learningActivity || []} />
          </div>

          {/* Bảng top người dùng */}
          <TopUsersTable data={data?.topUsers || []} />
        </div>
      )}

      {/* Modal drill-down — danh sách chi tiết theo chỉ số + kỳ đã click.
          `key` để remount mỗi lần đổi chỉ số/kỳ → reset tìm kiếm & phân trang. */}
      <UserActivityModal
        key={`${detail?.metric || 'none'}-${detail?.period || 'none'}`}
        metric={detail?.metric}
        period={detail?.period}
        granularity={granularity}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}
