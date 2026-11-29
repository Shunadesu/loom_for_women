import Visit from '../models/Visit.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import {
  GRANULARITIES,
  buildPeriods,
  fillPeriods,
  parseDateInput,
  resolveRange,
  startOfUtcDay,
  endOfUtcDay,
} from '../utils/periods.js';

/**
 * Thống kê lượt truy cập cho admin.
 * Một lần gọi trả về toàn bộ dữ liệu cho các biểu đồ.
 *
 * Helper về kỳ (granularity) dùng chung với `utils/periods.js`.
 */

export const getVisitStats = async (req, res) => {
  try {
    const granularity = GRANULARITIES[req.query.granularity]
      ? req.query.granularity
      : 'day';
    const conf = GRANULARITIES[granularity];

    const { from, to, periods } = resolveRange(
      granularity,
      req.query.from,
      req.query.to
    );
    const range = { $gte: from, $lte: to };

    // ─── Lượt truy cập theo kỳ (tổng lượt xem) ───
    const viewsByPeriodRaw = await Visit.aggregate([
      { $match: { visitedAt: range } },
      {
        $group: {
          _id: { $dateToString: { format: conf.format, date: '$visitedAt' } },
          views: { $sum: 1 },
        },
      },
      { $project: { _id: 0, period: '$_id', views: 1 } },
    ]);

    // ─── Người dùng duy nhất theo kỳ (bỏ qua sessionId rỗng) ───
    const uniqueByPeriodRaw = await Visit.aggregate([
      { $match: { visitedAt: range, sessionId: { $nin: ['', null] } } },
      {
        $group: {
          _id: {
            period: { $dateToString: { format: conf.format, date: '$visitedAt' } },
            sid: '$sessionId',
          },
        },
      },
      {
        $group: {
          _id: '$_id.period',
          uniqueVisitors: { $sum: 1 },
        },
      },
      { $project: { _id: 0, period: '$_id', uniqueVisitors: 1 } },
    ]);

    const visitsByPeriod = fillPeriods(periods, viewsByPeriodRaw, ['views']).map(
      (row) => {
        const u = uniqueByPeriodRaw.find((r) => r.period === row.period);
        return { ...row, uniqueVisitors: u ? Number(u.uniqueVisitors) || 0 : 0 };
      }
    );

    // ─── Người đăng ký mới theo kỳ ───
    const usersByPeriodRaw = await User.aggregate([
      { $match: { createdAt: range } },
      {
        $group: {
          _id: { $dateToString: { format: conf.format, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, period: '$_id', count: 1 } },
    ]);
    const usersByPeriod = fillPeriods(periods, usersByPeriodRaw, ['count']);

    // ─── Lượt xem khóa học theo kỳ ───
    const courseViewsByPeriodRaw = await Visit.aggregate([
      { $match: { visitedAt: range, pageType: 'course_detail' } },
      {
        $group: {
          _id: { $dateToString: { format: conf.format, date: '$visitedAt' } },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, period: '$_id', count: 1 } },
    ]);
    const courseViewsByPeriod = fillPeriods(
      periods,
      courseViewsByPeriodRaw,
      ['count']
    );

    // ─── Tổng quan ───
    const [totalsAgg, uniqueAgg] = await Promise.all([
      Visit.aggregate([
        { $match: { visitedAt: range } },
        {
          $group: {
            _id: null,
            views: { $sum: 1 },
            courseViews: {
              $sum: { $cond: [{ $eq: ['$pageType', 'course_detail'] }, 1, 0] },
            },
          },
        },
      ]),
      Visit.aggregate([
        { $match: { visitedAt: range, sessionId: { $nin: ['', null] } } },
        { $group: { _id: '$sessionId' } },
        { $count: 'total' },
      ]),
    ]);

    const totalsRow = totalsAgg[0] || {};
    const newUsers = usersByPeriodRaw.reduce(
      (acc, r) => acc + (Number(r.count) || 0),
      0
    );

    // ─── Top khóa học được xem nhiều nhất ───
    const topCoursesRaw = await Visit.aggregate([
      {
        $match: {
          visitedAt: range,
          pageType: 'course_detail',
          courseId: { $ne: null },
        },
      },
      { $group: { _id: '$courseId', views: { $sum: 1 } } },
      { $sort: { views: -1 } },
      { $limit: 10 },
    ]);

    const courseIds = topCoursesRaw.map((r) => r._id);
    const courses = courseIds.length
      ? await Course.find({ _id: { $in: courseIds } })
          .select('title slug thumbnail')
          .lean()
      : [];
    const courseMap = new Map(courses.map((c) => [String(c._id), c]));

    const topCourses = topCoursesRaw.map((r) => ({
      courseId: String(r._id),
      title: courseMap.get(String(r._id))?.title || '(Khóa học đã xoá)',
      slug: courseMap.get(String(r._id))?.slug || '',
      views: r.views,
    }));

    // ─── Top trang được xem nhiều nhất ───
    const byPathRaw = await Visit.aggregate([
      { $match: { visitedAt: range } },
      {
        $group: {
          _id: { path: '$path', pageType: '$pageType' },
          views: { $sum: 1 },
        },
      },
      { $sort: { views: -1 } },
      { $limit: 10 },
      { $project: { _id: 0, path: '$_id.path', pageType: '$_id.pageType', views: 1 } },
    ]);

    // ─── Phân bổ theo loại trang ───
    const byPageTypeRaw = await Visit.aggregate([
      { $match: { visitedAt: range } },
      { $group: { _id: '$pageType', views: { $sum: 1 } } },
      { $project: { _id: 0, pageType: '$_id', views: 1 } },
    ]);

    res.json({
      granularity,
      range: { from: from.toISOString(), to: to.toISOString() },
      totals: {
        views: totalsRow.views || 0,
        uniqueVisitors: uniqueAgg[0]?.total || 0,
        newUsers,
        courseViews: totalsRow.courseViews || 0,
        topPage: byPathRaw[0]
          ? { path: byPathRaw[0].path, pageType: byPathRaw[0].pageType }
          : null,
      },
      visitsByPeriod,
      usersByPeriod,
      courseViewsByPeriod,
      topCourses,
      byPath: byPathRaw,
      byPageType: byPageTypeRaw,
    });
  } catch (err) {
    console.error('getVisitStats error', err);
    res.status(500).json({ error: 'Lấy thống kê truy cập thất bại.' });
  }
};

/**
 * Danh sách bản ghi truy cập gần đây (dùng cho bảng chi tiết).
 */
export const listRecentVisits = async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const items = await Visit.find()
      .sort({ visitedAt: -1 })
      .limit(limit)
      .populate({ path: 'courseId', select: 'title slug' })
      .lean();
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: 'Lấy danh sách truy cập thất bại.' });
  }
};
