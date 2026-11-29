import User from '../models/User.js';
import Visit from '../models/Visit.js';
import Course from '../models/Course.js';
import {
  GRANULARITIES,
  fillPeriods,
  normalizeGranularity,
  resolvePeriodRange,
  resolveRange,
} from '../utils/periods.js';

/**
 * Thống kê "hành trình người dùng" cho admin.
 *
 * 3 chỉ số (đều là SỐ NGƯỜI, không phải số lượt):
 *   - registered : user tạo tài khoản trong kỳ        → User.createdAt
 *   - login      : user có đăng nhập lần cuối trong kỳ → User.lastLoginAt
 *   - learning   : user duy nhất quay lại trang học    → Visit(pageType='course_detail')
 *                  (chỉ tính user đã đăng nhập ⇒ Visit.userId != null)
 *
 * Chi tiết (drill-down) cho từng kỳ: xem `getUserActivityUsers`.
 */

/** Metadata của 3 chỉ số — dùng chung cho validate + label. */
export const ACTIVITY_METRICS = {
  register: { key: 'register', label: 'Đăng ký tài khoản' },
  login: { key: 'login', label: 'Đăng nhập lần cuối' },
  learn: { key: 'learn', label: 'Quay lại trang học' },
};

/** Chuẩn hoá metric đầu vào — luôn trả về key hợp lệ. */
const normalizeMetric = (value) =>
  ACTIVITY_METRICS[value] ? value : 'register';

/**
 * GET /api/admin/users/activity?granularity=day|month|year&from=&to=
 *
 * Trả về chuỗi số theo kỳ cho cả 3 chỉ số + tổng trong toàn khoảng.
 */
export const getUserActivity = async (req, res) => {
  try {
    const granularity = normalizeGranularity(req.query.granularity);
    const conf = GRANULARITIES[granularity];
    const { from, to, periods } = resolveRange(
      granularity,
      req.query.from,
      req.query.to
    );
    const range = { $gte: from, $lte: to };

    const [registeredRaw, loginRaw, learningRaw] = await Promise.all([
      // Đăng ký tài khoản trong kỳ.
      User.aggregate([
        { $match: { createdAt: range } },
        {
          $group: {
            _id: { $dateToString: { format: conf.format, date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, period: '$_id', count: 1 } },
      ]),

      // Đăng nhập lần cuối trong kỳ.
      User.aggregate([
        { $match: { lastLoginAt: range } },
        {
          $group: {
            _id: { $dateToString: { format: conf.format, date: '$lastLoginAt' } },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, period: '$_id', count: 1 } },
      ]),

      // Số user DUY NHẤT quay lại trang học trong kỳ.
      // Group 1: (kỳ, user) → group 2: kỳ → đếm số user khác nhau.
      Visit.aggregate([
        {
          $match: {
            visitedAt: range,
            pageType: 'course_detail',
            userId: { $ne: null },
          },
        },
        {
          $group: {
            _id: {
              period: {
                $dateToString: { format: conf.format, date: '$visitedAt' },
              },
              uid: '$userId',
            },
          },
        },
        {
          $group: {
            _id: '$_id.period',
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, period: '$_id', count: 1 } },
      ]),
    ]);

    const registeredByPeriod = fillPeriods(periods, registeredRaw, ['count']);
    const loginByPeriod = fillPeriods(periods, loginRaw, ['count']);
    const learningByPeriod = fillPeriods(periods, learningRaw, ['count']);

    // Gộp 3 chuỗi thành 1 mảng theo kỳ (cùng thứ tự với `periods`).
    const rows = periods.map((p, i) => ({
      period: p,
      registered: registeredByPeriod[i].count,
      login: loginByPeriod[i].count,
      learning: learningByPeriod[i].count,
    }));

    const totals = rows.reduce(
      (acc, r) => ({
        registered: acc.registered + r.registered,
        login: acc.login + r.login,
        learning: acc.learning + r.learning,
      }),
      { registered: 0, login: 0, learning: 0 }
    );

    res.json({
      granularity,
      range: { from: from.toISOString(), to: to.toISOString() },
      periods: rows,
      totals,
    });
  } catch (err) {
    console.error('getUserActivity error', err);
    res.status(500).json({ error: 'Lấy thống kê hành trình người dùng thất bại.' });
  }
};

/**
 * GET /api/admin/users/activity/users
 *   ?metric=register|login|learn
 *   &granularity=day|month|year
 *   &period=2026-11-29 | 2026-11 | 2026
 *   &page=1&limit=20&search=
 *
 * Danh sách người dùng tương ứng với 1 chỉ số trong 1 kỳ (drill-down).
 */
export const getUserActivityUsers = async (req, res) => {
  try {
    const metric = normalizeMetric(req.query.metric);
    const granularity = normalizeGranularity(req.query.granularity);
    const period = String(req.query.period || '').trim();

    const range = resolvePeriodRange(granularity, period);
    if (!range) {
      return res.status(400).json({
        error: 'Kỳ không hợp lệ cho granularity hiện tại.',
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = String(req.query.search || '').trim();

    const userFilter = {};
    if (search) {
      const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      userFilter.$or = [{ phone: re }, { name: re }];
    }

    if (metric === 'learn') {
      const result = await listLearningUsers({ range, page, limit, userFilter });
      return res.json({ ...result, granularity, period });
    }

    // register / login — đều lấy trực tiếp từ collection User.
    const dateField = metric === 'register' ? 'createdAt' : 'lastLoginAt';
    const filter = { ...userFilter, [dateField]: { $gte: range.from, $lte: range.to } };

    const [items, total] = await Promise.all([
      User.find(filter)
        .sort({ [dateField]: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    return res.json({
      metric,
      granularity,
      period,
      items: items.map((u) => ({
        _id: u._id,
        name: u.name || '',
        phone: u.phone || '',
        avatar: u.avatar || '',
        role: u.role || 'user',
        isActive: u.isActive !== false,
        location: u.location || '',
        createdAt: u.createdAt || null,
        lastLoginAt: u.lastLoginAt || null,
      })),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('getUserActivityUsers error', err);
    res.status(500).json({ error: 'Lấy danh sách chi tiết thất bại.' });
  }
};

/**
 * Drill-down cho chỉ số "quay lại trang học".
 *
 * Gộp theo user để có số lượt xem + lần xem cuối + danh sách khóa học,
 * sau đó lọc theo tìm kiếm (tên/SĐT) và phân trang.
 */
async function listLearningUsers({ range, page, limit, userFilter }) {
  // 1) Thống kê lượt xem theo user trong kỳ.
  const stats = await Visit.aggregate([
    {
      $match: {
        visitedAt: { $gte: range.from, $lte: range.to },
        pageType: 'course_detail',
        userId: { $ne: null },
      },
    },
    {
      $group: {
        _id: '$userId',
        visits: { $sum: 1 },
        lastVisitAt: { $max: '$visitedAt' },
        courseIds: { $addToSet: '$courseId' },
      },
    },
  ]);

  const statsMap = new Map(stats.map((s) => [String(s._id), s]));

  // 2) Lọc theo tìm kiếm + phân trang trên tập user có lượt xem.
  const filter = { ...userFilter, _id: { $in: Array.from(statsMap.keys()) } };
  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  // 3) Tên khóa học cho các khóa được xem.
  const courseIds = new Set();
  stats.forEach((s) => {
    (s.courseIds || []).forEach((id) => {
      if (id) courseIds.add(String(id));
    });
  });
  const courses = courseIds.size
    ? await Course.find({ _id: { $in: Array.from(courseIds) } })
        .select('title slug')
        .lean()
    : [];
  const courseMap = new Map(courses.map((c) => [String(c._id), c]));

  const items = users.map((u) => {
    const st = statsMap.get(String(u._id)) || {};
    const visited = (st.courseIds || [])
      .map((id) => courseMap.get(String(id)))
      .filter(Boolean)
      .map((c) => ({ courseId: String(c._id), title: c.title, slug: c.slug }));
    return {
      _id: u._id,
      name: u.name || '',
      phone: u.phone || '',
      avatar: u.avatar || '',
      role: u.role || 'user',
      isActive: u.isActive !== false,
      location: u.location || '',
      createdAt: u.createdAt || null,
      lastLoginAt: u.lastLoginAt || null,
      visits: st.visits || 0,
      lastVisitAt: st.lastVisitAt || null,
      courses: visited,
    };
  });

  return {
    metric: 'learn',
    items,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}
