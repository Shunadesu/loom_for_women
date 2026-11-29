/**
 * Biểu đồ "hành trình người dùng" — 3 chỉ số trong 1 biểu đồ, click được.
 *
 *   - Đăng ký tài khoản   (User.createdAt)
 *   - Đăng nhập lần cuối  (User.lastLoginAt)
 *   - Quay lại trang học  (Visit pageType='course_detail', user đã đăng nhập)
 *
 * Dùng chung style với UserStatsCharts.jsx (TOOLTIP_STYLE / AXIS_PROPS / Card).
 */
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { TOOLTIP_STYLE, AXIS_PROPS, Card } from './UserStatsCharts.jsx';

/** Màu & nhãn của 3 chỉ số — dùng cho cả legend lẫn drill-down. */
export const ACTIVITY_SERIES = {
  registered: { label: 'Đăng ký tài khoản', color: '#E60067', metric: 'register' },
  login: { label: 'Đăng nhập lần cuối', color: '#0D9488', metric: 'login' },
  learning: { label: 'Quay lại trang học', color: '#F59E0B', metric: 'learn' },
};

/**
 * Trích "period" (kỳ) từ entry mà recharts truyền cho onClick của <Bar>.
 *
 * recharts 3.x gọi onClick(entry, index, event) với `entry` là
 * BarRectangleItem — luôn có `payload` là dòng dữ liệu gốc.
 */
export function pickPeriod(entry) {
  if (!entry) return null;
  if (typeof entry === 'string') return entry;
  if (entry.payload && entry.payload.period) return entry.payload.period;
  if (entry.period) return entry.period;
  return null;
}

/**
 * Biểu đồ nhóm 3 cột theo kỳ.
 * @param {{ data?: Array<object>, onSelect?: (metric: string, period: string) => void }} props
 *   `onSelect(metric, period)` được gọi khi admin click vào 1 cột.
 */
export function UserJourneyChart({ data = [], onSelect }) {
  // Mỗi <Bar> gắn onClick riêng → biết chính xác admin click chỉ số nào.
  const handleBarClick = (metric) => (entry) => {
    if (!onSelect) return;
    const period = pickPeriod(entry);
    if (!period) return;
    onSelect(metric, period);
  };

  const hasData = data.some(
    (d) => (d.registered || 0) + (d.login || 0) + (d.learning || 0) > 0
  );

  return (
    <Card title="Hành trình người dùng theo kỳ" icon="🚶">
      <p className="mb-1 text-[10px] text-slate-400">
        Click vào cột để xem danh sách người dùng chi tiết trong kỳ đó.
        &ldquo;Quay lại trang học&rdquo; chỉ tính lượt xem của tài khoản đã đăng nhập.
      </p>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
            barGap={2}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="period" {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#f8fafc' }} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Bar
              dataKey="registered"
              name={ACTIVITY_SERIES.registered.label}
              fill={ACTIVITY_SERIES.registered.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
              cursor={onSelect ? 'pointer' : undefined}
              onClick={handleBarClick('register')}
            />
            <Bar
              dataKey="login"
              name={ACTIVITY_SERIES.login.label}
              fill={ACTIVITY_SERIES.login.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
              cursor={onSelect ? 'pointer' : undefined}
              onClick={handleBarClick('login')}
            />
            <Bar
              dataKey="learning"
              name={ACTIVITY_SERIES.learning.label}
              fill={ACTIVITY_SERIES.learning.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
              cursor={onSelect ? 'pointer' : undefined}
              onClick={handleBarClick('learn')}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {!hasData && (
        <p className="mt-1 text-center text-[11px] text-slate-400">
          Chưa có dữ liệu hoạt động trong kỳ này.
        </p>
      )}
    </Card>
  );
}
