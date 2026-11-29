/**
 * Biểu đồ thống kê người dùng (tab "Thống kê" ở trang Quản lý Người dùng).
 *
 * Dùng chung style với AnalyticsCharts.jsx (TOOLTIP_STYLE / AXIS_PROPS / Card)
 * để 2 trang thống kê trông giống nhau.
 */
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

export const TOOLTIP_STYLE = {
  backgroundColor: '#fff',
  border: '1px solid #cbd5e1',
  borderRadius: '12px',
  fontSize: '11px',
};

export const AXIS_PROPS = {
  stroke: '#64748b',
  style: { fontSize: '11px' },
};

export const Card = ({ title, icon, children, className = '' }) => (
  <div className={`rounded-xl border border-slate-200 bg-white p-3 shadow-xs ${className}`}>
    <h3 className="mb-2 flex items-center gap-2 text-[11px] font-extrabold text-slate-800">
      <span aria-hidden="true">{icon}</span>
      <span>{title}</span>
    </h3>
    {children}
  </div>
);

/** Nhãn tiếng Việt cho giới tính (backend trả về 'female' | 'male' | 'other' | ''). */
const GENDER_LABELS = {
  female: { label: 'Nữ', color: '#E60067' },
  male: { label: 'Nam', color: '#0D9488' },
  other: { label: 'Khác', color: '#F59E0B' },
  '': { label: 'Chưa cung cấp', color: '#94A3B8' },
};

/** Nhãn tiếng Việt cho nhóm tuổi. */
const AGE_GROUP_LABELS = {
  under18: 'Dưới 18',
  '18-24': '18 – 24',
  '25-34': '25 – 34',
  '35-44': '35 – 44',
  '45-54': '45 – 54',
  '55+': '55 trở lên',
  unknown: 'Chưa cung cấp',
};

const AGE_GROUP_ORDER = [
  'under18',
  '18-24',
  '25-34',
  '35-44',
  '45-54',
  '55+',
  'unknown',
];

/** Màu theo cấp điểm (khớp với TIER_STYLES ở tab "Quản lý"). */
const TIER_COLORS = {
  newcomer: '#94A3B8',
  silver: '#64748B',
  gold: '#F59E0B',
  platinum: '#06B6D4',
};

/** Nhãn + màu cho từng loại giao dịch điểm. */
const POINT_TYPE_META = {
  lesson_complete: { label: 'Hoàn thành bài học', color: '#E60067' },
  quiz_correct: { label: 'Trả lời đúng quiz', color: '#3B82F6' },
  course_finish: { label: 'Hoàn thành khóa học', color: '#F59E0B' },
  comment: { label: 'Bình luận', color: '#0D9488' },
  admin_award: { label: 'Admin thưởng', color: '#8B5CF6' },
  spent: { label: 'Đã tiêu điểm', color: '#EF4444' },
};

/**
 * 1. Đăng ký mới theo kỳ (Area).
 *
 * LƯU Ý: recharts 3.x không truyền `onClick` xuống thẻ `<Area>` (chỉ `<Bar>`
 * mới hỗ trợ). Vì vậy drill-down ở đây dùng `onClick` cấp chart, đọc
 * `activeLabel` (giá trị trục X = kỳ) và `activeDataKey` (chỉ số).
 *
 * @param {{ data?: Array<object>, onSelect?: (metric: string, period: string) => void }} props
 *   `onSelect` được gọi khi click vào biểu đồ (drill-down).
 */
export function RegistrationsAreaChart({ data = [], onSelect }) {
  const handleChartClick = (state) => {
    if (!onSelect || !state) return;
    const period = state.activeLabel;
    if (!period) return;
    // Chỉ kích hoạt khi đang hover vào chính series đăng ký.
    if (state.activeDataKey && state.activeDataKey !== 'count') return;
    onSelect('register', period);
  };

  return (
    <Card title="Đăng ký mới theo kỳ" icon="👥">
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
            onClick={handleChartClick}
          >
            <defs>
              <linearGradient id="colorUserRegistrations" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#E60067" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#E60067" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="period" {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Area
              type="monotone"
              dataKey="count"
              name="Đăng ký mới"
              stroke="#E60067"
              strokeWidth={2.5}
              fill="url(#colorUserRegistrations)"
              cursor={onSelect ? 'pointer' : undefined}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/**
 * 2. Đăng nhập theo kỳ (Bar) — theo mốc đăng nhập gần nhất.
 *
 * `<Bar>` hỗ trợ `onClick(entry)` với `entry.payload` là dòng dữ liệu gốc.
 *
 * @param {{ data?: Array<object>, onSelect?: (metric: string, period: string) => void }} props
 */
export function LoginsBarChart({ data = [], onSelect }) {
  const handleClick = (entry) => {
    if (!onSelect) return;
    const period = entry?.payload?.period || entry?.period;
    if (!period) return;
    onSelect('login', period);
  };

  return (
    <Card title="Người dùng đăng nhập trong kỳ" icon="🔑">
      <p className="mb-1 text-[10px] text-slate-400">
        Đếm theo mốc đăng nhập gần nhất (lastLoginAt), không phải số lượt đăng nhập.
      </p>
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="period" {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#f8fafc' }} />
            <Bar
              dataKey="count"
              name="Đăng nhập"
              fill="#0D9488"
              radius={[4, 4, 0, 0]}
              cursor={onSelect ? 'pointer' : undefined}
              onClick={handleClick}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 3. Phân bổ cấp điểm (Pie). */
export function TierPieChart({ data = [] }) {
  const chartData = data.map((d) => ({
    name: d.label || d.key,
    value: d.count || 0,
    color: TIER_COLORS[d.key] || '#94A3B8',
  }));

  return (
    <Card title="Phân bổ cấp điểm" icon="★">
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              outerRadius={80}
              dataKey="value"
              nameKey="name"
              stroke="#fff"
              strokeWidth={2}
              label={({ name, percent }) =>
                `${name} ${((percent || 0) * 100).toFixed(0)}%`
              }
              labelLine
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 4. Phân bổ giới tính (Pie). */
export function GenderPieChart({ data = [] }) {
  const chartData = data.map((d) => {
    const meta = GENDER_LABELS[d.gender] || { label: d.gender || 'Không rõ', color: '#94A3B8' };
    return { name: meta.label, value: d.count || 0, color: meta.color };
  });

  return (
    <Card title="Phân bổ giới tính" icon="⚧">
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              outerRadius={80}
              dataKey="value"
              nameKey="name"
              stroke="#fff"
              strokeWidth={2}
              label={({ name, percent }) =>
                `${name} ${((percent || 0) * 100).toFixed(0)}%`
              }
              labelLine
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 5. Phân bổ nhóm tuổi (Bar ngang). */
export function AgeGroupBarChart({ data = [] }) {
  const map = new Map(data.map((d) => [d.group, d.count || 0]));
  const chartData = AGE_GROUP_ORDER.map((g) => ({
    group: g,
    label: AGE_GROUP_LABELS[g] || g,
    count: map.get(g) || 0,
  }));

  return (
    <Card title="Phân bổ nhóm tuổi" icon="🎂">
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 0, right: 20, left: 10, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
            <XAxis type="number" allowDecimals={false} {...AXIS_PROPS} />
            <YAxis type="category" dataKey="label" width={95} {...AXIS_PROPS} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#f8fafc' }} />
            <Bar dataKey="count" name="Người dùng" fill="#3B82F6" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 6. Top 10 khu vực (Bar ngang). */
export function LocationBarChart({ data = [] }) {
  const chartData = data.map((d) => ({
    location: d.location,
    count: d.count || 0,
  }));

  return (
    <Card title="Top 10 khu vực của người dùng" icon="📍">
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 0, right: 20, left: 10, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
            <XAxis type="number" allowDecimals={false} {...AXIS_PROPS} />
            <YAxis
              type="category"
              dataKey="location"
              width={130}
              {...AXIS_PROPS}
              tickFormatter={(v) => (v?.length > 20 ? `${v.slice(0, 20)}…` : v)}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#f8fafc' }} />
            <Bar dataKey="count" name="Người dùng" fill="#E60067" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/**
 * 7. Nguồn điểm tích lũy (Pie).
 *
 * Diện tích pie = SỐ LƯỢT GIAO DỊCH theo từng loại (vì `delta` có thể âm
 * với loại 'spent' nên không dùng làm giá trị pie). Tooltip hiển thị thêm
 * tổng điểm của từng loại.
 */
export function PointTypePieChart({ data = [] }) {
  const chartData = data.map((d) => {
    const meta = POINT_TYPE_META[d.type] || { label: d.type, color: '#94A3B8' };
    return {
      name: meta.label,
      value: d.count || 0,
      points: d.total || 0,
      color: meta.color,
    };
  });

  const renderTooltip = ({ active, payload }) => {
    if (!active || !payload || payload.length === 0) return null;
    const p = payload[0].payload;
    return (
      <div style={TOOLTIP_STYLE} className="px-2 py-1.5">
        <p className="font-bold text-slate-800">{p.name}</p>
        <p className="text-slate-600">{p.value.toLocaleString('vi-VN')} lượt</p>
        <p className="text-slate-600">
          {p.points.toLocaleString('vi-VN')} điểm
        </p>
      </div>
    );
  };

  return (
    <Card title="Nguồn điểm tích lũy" icon="💎">
      <p className="mb-1 text-[10px] text-slate-400">
        Biểu đồ tròn tính theo số lượt giao dịch; tổng điểm xem khi rê chuột.
      </p>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              outerRadius={80}
              dataKey="value"
              nameKey="name"
              stroke="#fff"
              strokeWidth={2}
              label={({ name, percent }) =>
                `${name} ${((percent || 0) * 100).toFixed(0)}%`
              }
              labelLine
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={renderTooltip} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 8. Hoạt động học tập — số khóa đang học / đã hoàn thành (Bar). */
export function LearningActivityChart({ data = [] }) {
  const chartData = data.map((d) => ({
    bucket: d.bucket,
    label: d.bucket === '3+' ? '3 khóa trở lên' : `${d.bucket} khóa`,
    inProgress: d.inProgress || 0,
    completed: d.completed || 0,
  }));

  return (
    <Card title="Người dùng theo số khóa đang học / hoàn thành" icon="🎓">
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="label" {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#f8fafc' }} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Bar
              dataKey="inProgress"
              name="Đang học"
              fill="#F59E0B"
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="completed"
              name="Đã hoàn thành"
              fill="#10B981"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** 9. Bảng top 10 người dùng theo điểm. */
export function TopUsersTable({ data = [] }) {
  return (
    <Card title="Top 10 người dùng theo điểm" icon="🏆">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="px-2 py-1.5 text-left text-[10px] font-bold uppercase text-slate-600">
                #
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-bold uppercase text-slate-600">
                Người dùng
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-bold uppercase text-slate-600">
                Cấp
              </th>
              <th className="px-2 py-1.5 text-right text-[10px] font-bold uppercase text-slate-600">
                Điểm
              </th>
              <th className="px-2 py-1.5 text-right text-[10px] font-bold uppercase text-slate-600">
                Đăng nhập cuối
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-2 py-4 text-center text-[11px] text-slate-400">
                  Chưa có dữ liệu.
                </td>
              </tr>
            ) : (
              data.map((row, index) => (
                <tr key={row._id} className="hover:bg-slate-50">
                  <td className="px-2 py-1.5 text-[11px] font-bold text-slate-400">
                    {index + 1}
                  </td>
                  <td className="px-2 py-1.5">
                    <p className="truncate text-[11px] font-bold text-slate-900">
                      {row.name || row.phone || '—'}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">{row.phone}</p>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-slate-600">
                    {row.tier?.label || '—'}
                  </td>
                  <td className="px-2 py-1.5 text-right text-[11px] font-bold text-pink-700">
                    {(row.points || 0).toLocaleString('vi-VN')}
                  </td>
                  <td className="px-2 py-1.5 text-right text-[10px] text-slate-500">
                    {row.lastLoginAt
                      ? new Date(row.lastLoginAt).toLocaleDateString('vi-VN')
                      : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
