import User from '../models/User.js';
import PopupEvent from '../models/PopupEvent.js';
import Config, { CONFIG_ID } from '../models/Config.js';
import UserProgress from '../models/UserProgress.js';
import Certificate from '../models/Certificate.js';
import Favorite from '../models/Favorite.js';
import Order from '../models/Order.js';
import CourseComment from '../models/CourseComment.js';
import PointTransaction from '../models/PointTransaction.js';
import { getUserPoints, computeTierFromPoints, TIERS } from '../utils/points.js';
import {
  GRANULARITIES,
  fillPeriods,
  normalizeGranularity,
  resolveRange,
} from '../utils/periods.js';
import mongoose from 'mongoose';

const toOid = (id) =>
  mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id;

export const listUsers = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search || '').trim();

    const filter = {};
    if (search) {
      const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ phone: re }, { name: re }];
    }

    const [items, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    res.json({
      items: items.map((u) => u.toSafeJSON()),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    res.status(500).json({ error: 'Lấy danh sách users thất bại.' });
  }
};

export const getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Không tìm thấy user.' });

    const oid = toOid(req.params.id);

    // Chạy song song các aggregate để lấy tổng quan hoạt động.
    const [
      pointsTotal,
      progressRaw,
      certificatesCount,
      favoritesCount,
      ordersCount,
      commentsCount,
      recentTransactions,
    ] = await Promise.all([
      getUserPoints(oid),
      UserProgress.find({ userId: oid })
        .sort({ lastWatchedAt: -1, updatedAt: -1 })
        .limit(50)
        .populate({ path: 'courseId', select: 'title thumbnail slug' })
        .lean(),
      Certificate.countDocuments({ userId: oid }),
      Favorite.countDocuments({ userId: oid }),
      Order.countDocuments({ sellerUserId: oid }),
      CourseComment.countDocuments({ userId: oid }),
      PointTransaction.find({ userId: oid })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const coursesInProgress = progressRaw.filter(
      (p) => p.progressPct > 0 && p.progressPct < 100
    ).length;
    const coursesCompleted = progressRaw.filter((p) => p.progressPct >= 100).length;

    const summary = {
      points: pointsTotal,
      tier: computeTierFromPoints(pointsTotal),
      coursesInProgress,
      coursesCompleted,
      certificatesCount,
      favoritesCount,
      ordersCount,
      commentsCount,
      progress: progressRaw.map((p) => ({
        courseId: p.courseId?._id || null,
        course: p.courseId
          ? {
              title: p.courseId.title || '',
              thumbnail: p.courseId.thumbnail || '',
              slug: p.courseId.slug || '',
            }
          : null,
        progressPct: p.progressPct || 0,
        lastWatchedAt: p.lastWatchedAt || null,
        completedLessons: Array.isArray(p.completedLessons)
          ? p.completedLessons.length
          : 0,
        updatedAt: p.updatedAt || null,
      })),
      recentTransactions: recentTransactions.map((tx) => ({
        _id: tx._id,
        delta: tx.delta,
        type: tx.type,
        description: tx.description || '',
        createdAt: tx.createdAt,
      })),
    };

    res.json({ user: user.toSafeJSON(), summary });
  } catch (err) {
    if (err.name === 'CastError') return res.status(400).json({ error: 'ID không hợp lệ.' });
    res.status(500).json({ error: 'Lấy user thất bại.' });
  }
};

/**
 * Danh sách users kèm tóm tắt hoạt động (điểm, tier, số khóa đang học/hoàn thành, chứng chỉ).
 * Dùng cho bảng UserManager — gom aggregate vào 1 round-trip để tránh N+1.
 */
export const listUsersSummary = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search || '').trim();
    const role = (req.query.role || '').trim();
    const isActiveParam = req.query.isActive;

    const filter = {};
    if (search) {
      const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ phone: re }, { name: re }];
    }
    if (role && ['user', 'admin'].includes(role)) filter.role = role;
    if (isActiveParam === 'true') filter.isActive = true;
    if (isActiveParam === 'false') filter.isActive = false;

    const [items, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const ids = items.map((u) => u._id);

    // Aggregate song song cho cả page.
    const [pointsAgg, progressAgg, certAgg] = await Promise.all([
      ids.length
        ? PointTransaction.aggregate([
            { $match: { userId: { $in: ids } } },
            {
              $group: {
                _id: '$userId',
                totalPoints: { $sum: '$delta' },
              },
            },
          ])
        : Promise.resolve([]),
      ids.length
        ? UserProgress.aggregate([
            { $match: { userId: { $in: ids } } },
            {
              $group: {
                _id: '$userId',
                coursesInProgress: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $gt: ['$progressPct', 0] },
                          { $lt: ['$progressPct', 100] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                coursesCompleted: {
                  $sum: { $cond: [{ $gte: ['$progressPct', 100] }, 1, 0] },
                },
              },
            },
          ])
        : Promise.resolve([]),
      ids.length
        ? Certificate.aggregate([
            { $match: { userId: { $in: ids } } },
            { $group: { _id: '$userId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
    ]);

    const pointsMap = new Map(pointsAgg.map((r) => [String(r._id), r.totalPoints]));
    const progressMap = new Map(
      progressAgg.map((r) => [
        String(r._id),
        {
          coursesInProgress: r.coursesInProgress || 0,
          coursesCompleted: r.coursesCompleted || 0,
        },
      ])
    );
    const certMap = new Map(certAgg.map((r) => [String(r._id), r.count]));

    const enriched = items.map((u) => {
      const points = pointsMap.get(String(u._id)) || 0;
      const prog = progressMap.get(String(u._id)) || {
        coursesInProgress: 0,
        coursesCompleted: 0,
      };
      const certs = certMap.get(String(u._id)) || 0;
      return {
        ...u,
        summary: {
          points,
          tier: computeTierFromPoints(points),
          ...prog,
          certificatesCount: certs,
        },
      };
    });

    res.json({
      items: enriched,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    res.status(500).json({ error: 'Lấy danh sách users (summary) thất bại.' });
  }
};

/**
 * Thống kê người dùng tổng hợp cho tab "Thống kê" ở trang Quản lý Người dùng.
 *
 * Một lần gọi trả về toàn bộ dữ liệu cho KPI + các biểu đồ:
 *   - KPI          : tổng/đang hoạt động/đã khoá, đăng ký & đăng nhập trong kỳ, điểm
 *   - Biểu đồ kỳ  : đăng ký mới, đăng nhập theo kỳ
 *   - Nhân khẩu học: giới tính, nhóm tuổi, khu vực
 *   - Điểm         : phân bổ cấp (tier), nguồn điểm, top người dùng
 *   - Học tập      : phân bổ số khóa đang học / đã hoàn thành
 *
 * Query: ?granularity=day|month|year (mặc định day), tuỳ chọn &from=&to=
 */
export const getUserStats = async (req, res) => {
  try {
    const granularity = normalizeGranularity(req.query.granularity);
    const conf = GRANULARITIES[granularity];
    const { from, to, periods } = resolveRange(
      granularity,
      req.query.from,
      req.query.to
    );
    const range = { $gte: from, $lte: to };

    // ─── Các aggregate chạy song song (1 lần round-trip) ───
    const [
      userPointsRaw,
      usersTotals,
      registrationsRaw,
      loginsRaw,
      genderAgg,
      ageAgg,
      locationAgg,
      pointTypeAgg,
      learningAgg,
    ] = await Promise.all([
      // Điểm của từng user.
      // $unwind + preserveNullAndEmptyArrays: user chưa có giao dịch điểm vẫn
      // xuất hiện với points = 0 (tương đương $lookup rồi $sum) → không N+1.
      User.aggregate([
        {
          $lookup: {
            from: 'pointtransactions',
            localField: '_id',
            foreignField: 'userId',
            as: 'tx',
          },
        },
        { $unwind: { path: '$tx', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: '$_id',
            points: { $sum: { $ifNull: ['$tx.delta', 0] } },
            name: { $first: '$name' },
            phone: { $first: '$phone' },
            avatar: { $first: '$avatar' },
            role: { $first: '$role' },
            isActive: { $first: '$isActive' },
            lastLoginAt: { $first: '$lastLoginAt' },
            createdAt: { $first: '$createdAt' },
          },
        },
      ]),

      // Tổng quan + đăng ký/đăng nhập trong kỳ + tuổi trung bình
      User.aggregate([
        {
          $facet: {
            counts: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  active: { $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] } },
                  newInRange: {
                    $sum: { $cond: [{ $and: [{ $gte: ['$createdAt', from] }, { $lte: ['$createdAt', to] }] }, 1, 0] },
                  },
                  loginInRange: {
                    $sum: { $cond: [{ $and: [{ $gte: ['$lastLoginAt', from] }, { $lte: ['$lastLoginAt', to] }] }, 1, 0] },
                  },
                  avgAge: { $avg: '$age' },
                },
              },
            ],
          },
        },
      ]),

      // Đăng ký mới theo kỳ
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

      // Đăng nhập theo kỳ (theo mốc đăng nhập gần nhất)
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

      // Phân bổ giới tính
      User.aggregate([
        {
          $group: {
            _id: { $ifNull: ['$gender', ''] },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, gender: '$_id', count: 1 } },
        { $sort: { count: -1 } },
      ]),

      // Phân bổ nhóm tuổi
      User.aggregate([
        {
          $group: {
            _id: {
              $switch: {
                branches: [
                  { case: { $eq: [{ $ifNull: ['$age', null] }, null] }, then: 'unknown' },
                  { case: { $lt: ['$age', 18] }, then: 'under18' },
                  { case: { $lt: ['$age', 25] }, then: '18-24' },
                  { case: { $lt: ['$age', 35] }, then: '25-34' },
                  { case: { $lt: ['$age', 45] }, then: '35-44' },
                  { case: { $lt: ['$age', 55] }, then: '45-54' },
                  { case: { $gte: ['$age', 55] }, then: '55+' },
                ],
                default: 'unknown',
              },
            },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, group: '$_id', count: 1 } },
      ]),

      // Top khu vực (bỏ qua khu vực rỗng)
      User.aggregate([
        { $match: { location: { $nin: ['', null] } } },
        { $group: { _id: '$location', count: { $sum: 1 } } },
        { $project: { _id: 0, location: '$_id', count: 1 } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),

      // Nguồn điểm tích lũy
      PointTransaction.aggregate([
        {
          $group: {
            _id: '$type',
            count: { $sum: 1 },
            total: { $sum: '$delta' },
          },
        },
        { $project: { _id: 0, type: '$_id', count: 1, total: 1 } },
        { $sort: { count: -1 } },
      ]),

      // Số khóa học đang học / đã hoàn thành của từng user
      UserProgress.aggregate([
        {
          $group: {
            _id: '$userId',
            inProgress: {
              $sum: {
                $cond: [
                  { $and: [{ $gt: ['$progressPct', 0] }, { $lt: ['$progressPct', 100] }] },
                  1,
                  0,
                ],
              },
            },
            completed: {
              $sum: { $cond: [{ $gte: ['$progressPct', 100] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const countsRow = usersTotals[0]?.counts[0] || {};
    const registrationsByPeriod = fillPeriods(periods, registrationsRaw, ['count']);
    const loginsByPeriod = fillPeriods(periods, loginsRaw, ['count']);

    // ─── Tổng quan & điểm ───
    const userPoints = userPointsRaw.map((u) => ({
      ...u,
      tier: computeTierFromPoints(u.points || 0),
    }));

    const totalUsers = countsRow.total ?? userPoints.length;
    const activeUsers = countsRow.active ?? 0;
    const disabledUsers = totalUsers - activeUsers;
    const totalPoints = userPoints.reduce((acc, u) => acc + (u.points || 0), 0);
    const avgPoints = totalUsers > 0 ? totalPoints / totalUsers : 0;

    // Phân bổ cấp điểm — dùng computeTierFromPoints để đồng bộ ngưỡng với
    // bảng điểm & badge cấp ở tab "Quản lý".
    const tierMap = new Map(TIERS.map((t) => [t.key, { ...t, count: 0 }]));
    userPoints.forEach((u) => {
      const entry = tierMap.get(u.tier.key);
      if (entry) entry.count += 1;
    });
    const byTier = Array.from(tierMap.values()).map((t) => ({
      key: t.key,
      label: t.label,
      count: t.count,
    }));

    // Top người dùng theo điểm
    const topUsers = [...userPoints]
      .sort((a, b) => (b.points || 0) - (a.points || 0))
      .slice(0, 10)
      .map((u) => ({
        _id: u._id,
        name: u.name || '',
        phone: u.phone || '',
        avatar: u.avatar || '',
        role: u.role || 'user',
        points: u.points || 0,
        tier: u.tier,
        lastLoginAt: u.lastLoginAt || null,
      }));

    // ─── Hoạt động học tập ───
    // Bucket 0 = người dùng chưa có khóa nào đang học (hoặc chưa từng học).
    const BUCKETS = ['0', '1', '2', '3+'];
    const inProgressBuckets = new Map(BUCKETS.map((b) => [b, 0]));
    const completedBuckets = new Map(BUCKETS.map((b) => [b, 0]));
    learningAgg.forEach((row) => {
      const bucket = (n) => (n >= 3 ? '3+' : String(n));
      inProgressBuckets.set(bucket(row.inProgress || 0), (inProgressBuckets.get(bucket(row.inProgress || 0)) || 0) + 1);
      completedBuckets.set(bucket(row.completed || 0), (completedBuckets.get(bucket(row.completed || 0)) || 0) + 1);
    });
    // Người dùng không có bản ghi UserProgress nào → bucket 0 của cả 2 nhóm.
    const learningUsers = learningAgg.length;
    inProgressBuckets.set('0', (inProgressBuckets.get('0') || 0) + (totalUsers - learningUsers));
    completedBuckets.set('0', (completedBuckets.get('0') || 0) + (totalUsers - learningUsers));

    const learningActivity = BUCKETS.map((b) => ({
      bucket: b,
      inProgress: inProgressBuckets.get(b) || 0,
      completed: completedBuckets.get(b) || 0,
    }));

    res.json({
      granularity,
      range: { from: from.toISOString(), to: to.toISOString() },
      totals: {
        totalUsers,
        activeUsers,
        disabledUsers,
        newUsersInRange: countsRow.newInRange || 0,
        activeInRange: countsRow.loginInRange || 0,
        avgPoints,
        totalPoints,
        avgAge: countsRow.avgAge ?? null,
      },
      registrationsByPeriod,
      loginsByPeriod,
      byTier,
      byGender: genderAgg,
      byAgeGroup: ageAgg,
      byLocation: locationAgg,
      byPointType: pointTypeAgg,
      learningActivity,
      topUsers,
    });
  } catch (err) {
    console.error('getUserStats error', err);
    res.status(500).json({ error: 'Lấy thống kê người dùng thất bại.' });
  }
};

export const deleteUser = async (req, res) => {
  try {
    if (req.user._id.toString() === req.params.id) {
      return res.status(400).json({ error: 'Không thể xoá chính mình.' });
    }
    const u = await User.findByIdAndDelete(req.params.id);
    if (!u) return res.status(404).json({ error: 'Không tìm thấy user.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Xoá user thất bại.' });
  }
};

export const getStats = async (_req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const activeUsers = await User.countDocuments({ isActive: true });
    const newUsersLast7d = await User.countDocuments({
      createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    });

    const eventsByType = await PopupEvent.aggregate([
      { $group: { _id: '$eventType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const eventsLast7d = await PopupEvent.aggregate([
      { $match: { occurredAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const funnelAgg = await PopupEvent.aggregate([
      {
        $group: {
          _id: '$eventType',
          uniqueSessions: { $addToSet: '$sessionId' },
        },
      },
      {
        $project: {
          eventType: '$_id',
          uniqueCount: { $size: '$uniqueSessions' },
          _id: 0,
        },
      },
    ]);

    res.json({
      users: {
        total: totalUsers,
        active: activeUsers,
        newLast7d: newUsersLast7d,
      },
      events: {
        totalByType: eventsByType,
        last7d: eventsLast7d,
        funnelBySessions: funnelAgg,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Lấy thống kê thất bại.' });
  }
};

export const updateConfig = async (req, res) => {
  try {
    const updates = req.body || {};
    const allowed = [
      'welcomeTitle',
      'welcomeDesc',
      'welcomeBtn',
      'registerTitle',
      'registerSubtitle',
      'registerBtn',
      'loginBtn',
      'laterBtn',
      'themeColor',
      'primaryShade',
    ];
    const patch = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(updates, key)) patch[key] = updates[key];
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'Không có field hợp lệ để cập nhật.' });
    }
    const config = await Config.findByIdAndUpdate(
      CONFIG_ID,
      { $set: patch },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    res.json({ config });
  } catch (err) {
    res.status(500).json({ error: 'Cập nhật config thất bại.' });
  }
};