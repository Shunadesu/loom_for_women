/**
 * Seed "người quay lại trang học" theo ngày — dùng để dựng số liệu cho chỉ số
 * "Quay lại trang học" trên biểu đồ "Hành trình người dùng" (tab Thống kê,
 * trang Quản lý Người dùng của admin).
 *
 * CHỈ SỐ NÀY ĐẾM NHƯ SAO (khớp 100% với backend):
 *   Visit có  pageType = 'course_detail'
 *          VÀ userId != null      (tức là lượt xem của tài khoản đã đăng nhập)
 *   → đếm SỐ USER DUY NHẤT trong mỗi kỳ (group theo kỳ rồi theo user).
 *
 * Script ghi các bản ghi Visit với `referrer = SEED_MARKER` để nhận diện
 * được dữ liệu do script này tạo ra.
 *
 * Cách dùng:
 *   node scripts/seed-learning-returns.js
 *   node scripts/seed-learning-returns.js --dry-run
 *   node scripts/seed-learning-returns.js --keep-existing
 *   node scripts/seed-learning-returns.js --from 2026-11-16 --to 2026-11-29 --min 5 --max 10
 *   node scripts/seed-learning-returns.js --fixed 7
 *
 * Tuỳ chọn:
 *   --dry-run          Chỉ in kế hoạch, KHÔNG ghi DB.
 *   --keep-existing    KHÔNG xoá dữ liệu cũ trong khoảng ngày; chỉ thêm phần
 *                      còn thiếu để đạt đúng số người mỗi ngày. (Mặc định:
 *                      GHI ĐÈ — xoá hết lượt xem trang khóa học có userId trong
 *                      khoảng ngày rồi tạo lại cho đúng số liệu.)
 *   --with-login       Đặt luôn lastLoginAt cho các user seed trong ngày đó
 *                      (mặc định: KHÔNG đụng vào biểu đồ "số người đăng nhập").
 *   --from / --to      Khoảng ngày (YYYY-MM-DD). Mặc định 2026-11-16 → 2026-11-29.
 *   --min / --max      Số người tối thiểu / tối đa mỗi ngày. Mặc định 5 / 10.
 *   --fixed N          Ép đúng N người mỗi ngày (ghi đè --min/--max).
 *
 * Mốc thời gian dùng UTC (khớp với $dateToString trong backend aggregate).
 *
 * ⚠️ Mật khẩu chung cho các tài khoản seed (chỉ tạo khi DB thiếu user):
 *    biến SEED_USER_PASSWORD (mặc định "Seed@2026").
 *    Tài khoản này role "user", KHÔNG có quyền admin.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Visit from '../src/models/Visit.js';
import Course from '../src/models/Course.js';

// ─── Cấu hình ────────────────────────────────────────────────────────────────
const DEFAULT_FROM = '2026-11-16';
const DEFAULT_TO = '2026-11-29';
const DEFAULT_MIN = 5;
const DEFAULT_MAX = 10;

/** Đánh dấu bản ghi Visit do script này tạo (để xoá lại được). */
const SEED_MARKER = 'seed:learning-returns';

const SEED_PASSWORD = process.env.SEED_USER_PASSWORD || 'Seed@2026';
const BCRYPT_ROUNDS = 10;

// Khung giờ hoạt động (UTC) — rải lượt xem cho tự nhiên.
const DAY_START_HOUR = 6;
const DAY_END_HOUR = 22;

/** Số lượt xem trung bình mỗi người/ngày (họ có thể xem nhiều khóa). */
const MIN_VISITS_PER_USER = 1;
const MAX_VISITS_PER_USER = 3;

/** Tỉ lệ user của ngày hôm trước được giữ lại — mô phỏng người quay lại. */
const RETENTION_RATIO = 0.6;

const FIRST_NAMES = [
  'Nguyễn Thị Hương', 'Trần Thị Mai', 'Lê Thị Lan', 'Phạm Thị Ngọc',
  'Hoàng Thị Hạnh', 'Vũ Thị Thảo', 'Đặng Thị Quỳnh', 'Bùi Thị Hồng',
];

const MALE_NAMES = [
  'Nguyễn Văn An', 'Trần Văn Bình', 'Lê Văn Cường', 'Phạm Văn Dũng',
];

const LOCATIONS = [
  'KCN PouYuen', 'KCN Tân Bình', 'KCN Long Hậu', 'KCN VSIP',
  'KCN Nhơn Trạch', 'KCN Bình Dương',
];

const AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1494790108377-bec29f29330?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=300',
];

// ─── Tiện ích ───────────────────────────────────────────────────────────────

/** Khoảng [00:00:00.000, 23:59:59.999] UTC của một ngày YYYY-MM-DD. */
function dayRange(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(`${dateStr}T23:59:59.999Z`);
  if (Number.isNaN(start.getTime())) {
    throw new Error(`Ngày không hợp lệ: "${dateStr}" (cần định dạng YYYY-MM-DD)`);
  }
  return { start, end };
}

/** Danh sách ngày liên tiếp từ `from` đến `to` (đều là YYYY-MM-DD). */
function eachDay(from, to) {
  const days = [];
  const cursor = new Date(`${from}T00:00:00.000Z`);
  const last = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) {
    throw new Error('Khoảng ngày không hợp lệ (cần YYYY-MM-DD).');
  }
  if (cursor > last) {
    throw new Error(`--from (${from}) phải <= --to (${to}).`);
  }
  while (cursor <= last) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** Mốc thời gian ngẫu nhiên trong ngày (UTC), rải đều theo giờ hoạt động. */
function randomTimeInDay(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const minutes =
    DAY_START_HOUR * 60 +
    Math.floor(Math.random() * (DAY_END_HOUR - DAY_START_HOUR) * 60);
  return new Date(start.getTime() + minutes * 60 * 1000);
}

/** Tạo chuỗi không trùng trong tập `used` (dùng cho phone / passportSerial). */
function makeUnique(used, generator) {
  for (let i = 0; i < 10000; i += 1) {
    const value = generator(i);
    if (!used.has(value)) {
      used.add(value);
      return value;
    }
  }
  throw new Error('Không sinh được giá trị duy nhất.');
}

/** Chọn ngẫu nhiên N phần tử từ mảng (không trùng lặp). */
function pickRandom(arr, n) {
  const pool = [...arr];
  const out = [];
  const count = Math.min(n, pool.length);
  for (let i = 0; i < count; i += 1) {
    const idx = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

/** Đọc giá trị của cờ dạng `--key value` hoặc `--key=value`. */
function readFlag(argv, key, fallback = null) {
  const exact = argv.find((a) => a === `--${key}`);
  if (exact) {
    const idx = argv.indexOf(exact);
    return argv[idx + 1] ?? true;
  }
  const inline = argv.find((a) => a.startsWith(`--${key}=`));
  if (inline) return inline.slice(key.length + 3);
  return fallback;
}

// ─── Script ──────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const keepExisting = argv.includes('--keep-existing');
const withLogin = argv.includes('--with-login');

const from = String(readFlag(argv, 'from', DEFAULT_FROM));
const to = String(readFlag(argv, 'to', DEFAULT_TO));
const fixed = readFlag(argv, 'fixed', null);
const min = fixed !== null ? Number(fixed) : Number(readFlag(argv, 'min', DEFAULT_MIN));
const max = fixed !== null ? Number(fixed) : Number(readFlag(argv, 'max', DEFAULT_MAX));

if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min) {
  throw new Error(`Khoảng số người không hợp lệ: min=${min}, max=${max}`);
}

const seed = async () => {
  await connectDB();

  const days = eachDay(from, to);
  const { start: rangeStart, end: rangeEnd } = dayRange(from);
  const rangeEndOfLast = dayRange(to).end;

  // ─── Chuẩn bị dữ liệu nền ──────────────────────────────────────────────────
  const courses = await Course.find({ isActive: true })
    .select('_id title slug')
    .lean();
  if (courses.length === 0) {
    console.warn(
      '\n⚠️  Không tìm thấy khóa học nào đang active — Visit sẽ được tạo ' +
        'với courseId = null (vẫn được tính vào chỉ số "quay lại trang học").\n'
    );
  }

  // Pool user dùng để "quay lại" — ưu tiên user đã đăng ký TRƯỚC kỳ ngày.
  // Pool rộng hơn số người/ngày để việc chọn người mỗi ngày có tính ngẫu nhiên.
  const poolSize = Math.max(max * 2, 12);
  let pool = await User.find({ role: 'user', isActive: true })
    .sort({ createdAt: 1 })
    .limit(poolSize)
    .select('_id name phone createdAt')
    .lean();

  // Thiếu user → tự tạo để đủ pool.
  if (pool.length < poolSize) {
    const missing = poolSize - pool.length;
    const usedPhones = new Set(await User.distinct('phone'));
    const usedSerials = new Set(await User.distinct('passportSerial'));
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);

    let phoneCursor = 0;
    let serialCursor = 0;
    const docs = [];

    for (let i = 0; i < missing; i += 1) {
      const isMale = Math.random() < 0.25;
      const name = isMale
        ? MALE_NAMES[Math.floor(Math.random() * MALE_NAMES.length)]
        : FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];

      const phone = makeUnique(usedPhones, () => {
        phoneCursor += 1;
        return `0971${String(100000 + phoneCursor).slice(-6)}`;
      });

      const passportSerial = makeUnique(usedSerials, () => {
        serialCursor += 1;
        return `LP-L${to.replace(/-/g, '')}-${String(serialCursor).padStart(3, '0')}`;
      });

      // Tạo trước kỳ ngày để hợp lý với nghĩa "quay lại".
      const createdAt = new Date(
        rangeStart.getTime() - (30 + Math.floor(Math.random() * 300)) * 24 * 3600 * 1000
      );

      docs.push({
        phone,
        name,
        passwordHash,
        age: 18 + Math.floor(Math.random() * 45),
        occupation: 'Nhân viên',
        gender: isMale ? 'male' : 'female',
        role: 'user',
        isActive: true,
        location: Math.random() < 0.5
          ? LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)]
          : '',
        avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
        passportSerial,
        lastLoginAt: null,
        createdAt,
        updatedAt: createdAt,
      });
    }

    const inserted = await User.insertMany(docs);
    console.log(`\n👤 Đã tạo thêm ${inserted.length} user để đủ pool (${poolSize}).`);
    console.log(`   Mật khẩu chung: ${SEED_PASSWORD} (role "user")`);

    pool = await User.find({ role: 'user', isActive: true })
      .sort({ createdAt: 1 })
      .limit(poolSize)
      .select('_id name phone createdAt')
      .lean();
  }

  // ─── Đếm số hiện có (khớp cách backend aggregate) ──────────────────────────
  const countVisitors = async (day) => {
    const { start, end } = dayRange(day);
    const rows = await Visit.aggregate([
      {
        $match: {
          visitedAt: { $gte: start, $lte: end },
          pageType: 'course_detail',
          userId: { $ne: null },
        },
      },
      { $group: { _id: '$userId' } },
      { $count: 'n' },
    ]);
    return rows[0]?.n || 0;
  };

  const report = [];
  for (const day of days) {
    const current = await countVisitors(day);
    const target = min + Math.floor(Math.random() * (max - min + 1));
    report.push({ day, current, target });
  }

  // ─── In kế hoạch ──────────────────────────────────────────────────────────
  console.log('\n👣 Kế hoạch seed "quay lại trang học" (UTC)');
  console.log('─'.repeat(56));
  console.log('Ngày'.padEnd(14) + 'Hiện tại'.padStart(10) + 'Mục tiêu'.padStart(10));
  console.log('─'.repeat(56));
  report.forEach((r) => {
    console.log(r.day.padEnd(14) + String(r.current).padStart(10) + String(r.target).padStart(10));
  });
  console.log('─'.repeat(56));

  const mode = keepExisting ? 'BỔ SUNG (giữ dữ liệu cũ)' : 'GHI ĐÈ (xoá lượt xem cũ trong kỳ)';
  console.log(`Chế độ: ${mode}`);
  console.log(`Khoảng: ${from} → ${to}  (${days.length} ngày)`);
  console.log(`Số người/ngày: ${min}–${max}`);

  if (dryRun) {
    console.log('\n🔍 --dry-run: không ghi vào database.\n');
    await disconnectDB();
    process.exit(0);
  }

  // ─── Xoá dữ liệu cũ trong kỳ ───────────────────────────────────────────────
  const rangeFilter = {
    visitedAt: { $gte: rangeStart, $lte: rangeEndOfLast },
    pageType: 'course_detail',
    userId: { $ne: null },
  };

  let deleted = 0;
  if (keepExisting) {
    // Chỉ xoá bản ghi do script này tạo → chạy lại vẫn idempotent.
    const res = await Visit.deleteMany({ ...rangeFilter, referrer: SEED_MARKER });
    deleted = res.deletedCount || 0;
    console.log(`\n🧹 Đã xoá ${deleted} bản ghi seed cũ (giữ nguyên dữ liệu thật).`);
  } else {
    const res = await Visit.deleteMany(rangeFilter);
    deleted = res.deletedCount || 0;
    console.log(`\n🧹 Đã xoá ${deleted} lượt xem trang khóa học trong kỳ (ghi đè).`);
  }

  // ─── Tạo lượt xem mới ─────────────────────────────────────────────────────
  let created = 0;
  let previousDayUsers = [];

  for (const day of days) {
    const target = report.find((r) => r.day === day).target;

    // Giữ lại phần lớn user của ngày hôm trước (mô phỏng người quay lại),
    // phần còn lại chọn ngẫu nhiên từ pool.
    const keepCount = Math.min(
      previousDayUsers.length,
      target,
      Math.max(1, Math.round(target * RETENTION_RATIO))
    );
    const retained = previousDayUsers.slice(0, keepCount);
    const needed = target - retained.length;
    const fresh = pickRandom(
      pool.filter((u) => !retained.some((r) => String(r._id) === String(u._id))),
      needed
    );

    const chosen = [...retained, ...fresh];
    previousDayUsers = chosen;

    const docs = [];
    for (const user of chosen) {
      const visitCount =
        MIN_VISITS_PER_USER +
        Math.floor(Math.random() * (MAX_VISITS_PER_USER - MIN_VISITS_PER_USER + 1));

      for (let i = 0; i < visitCount; i += 1) {
        const course = courses.length
          ? courses[Math.floor(Math.random() * courses.length)]
          : null;
        const visitedAt = randomTimeInDay(day);
        docs.push({
          path: course ? `/khoa-hoc/${course.slug}` : '/khoa-hoc',
          pageType: 'course_detail',
          courseId: course ? course._id : null,
          userId: user._id,
          sessionId: `seed-lr-${String(user._id).slice(-8)}`,
          referrer: SEED_MARKER,
          device: Math.random() < 0.7 ? 'mobile' : 'desktop',
          visitedAt,
        });
      }

      if (withLogin) {
        // Đồng bộ mốc đăng nhập lần cuối trong ngày.
        await User.updateOne(
          { _id: user._id },
          { $set: { lastLoginAt: randomTimeInDay(day) } }
        );
      }
    }

    if (docs.length) {
      const inserted = await Visit.insertMany(docs);
      created += inserted.length;
      console.log(`✅ ${day}: ${chosen.length} người / ${inserted.length} lượt xem`);
    } else {
      console.log(`✅ ${day}: ${chosen.length} người / 0 lượt xem`);
    }
  }

  // ─── Xác nhận lại số liệu ──────────────────────────────────────────────────
  console.log('\n🔎 Kiểm tra lại sau khi seed (số user duy nhất/ngày):');
  for (const day of days) {
    const after = await countVisitors(day);
    const target = report.find((r) => r.day === day).target;
    const ok = after === target ? '✅' : '⚠️ ';
    console.log(`   ${ok} ${day}: ${after} / ${target}`);
  }

  console.log(`\n🎉 Tổng cộng đã tạo ${created} lượt xem.`);
  console.log('   Biểu đồ "Hành trình người dùng" sẽ hiển thị số này ngay.\n');

  await disconnectDB();
  process.exit(0);
};

seed().catch(async (err) => {
  console.error('\n❌ Lỗi:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
