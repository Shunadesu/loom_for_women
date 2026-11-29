/**
 * Seed user đăng ký theo ngày — dùng để dựng số liệu cho biểu đồ
 * "Đăng ký mới theo kỳ" ở trang Quản lý Người dùng (tab Thống kê).
 *
 * Mục tiêu: đảm bảo một ngày có ĐÚNG số lượt đăng ký mong muốn.
 * Script tự đếm số user hiện có trong ngày đó rồi chỉ tạo phần còn thiếu
 * → chạy lại nhiều lần vẫn giữ đúng số liệu, không tạo thừa.
 *
 * Cách dùng:
 *   node scripts/seed-user-registrations.js
 *   node scripts/seed-user-registrations.js 2026-11-14:57 2026-11-15:33
 *   node scripts/seed-user-registrations.js --dry-run
 *
 * Tuỳ chọn:
 *   --dry-run      Chỉ in kế hoạch (số hiện tại / mục tiêu / sẽ tạo), KHÔNG ghi DB.
 *   --with-login   Đặt luôn lastLoginAt trong cùng ngày (mặc định: để null —
 *                   không đụng vào biểu đồ "số lượt đăng nhập").
 *
 * Mốc thời gian dùng UTC (khớp với $dateToString trong backend aggregate).
 *
 * ⚠️ Mật khẩu chung cho các tài khoản seed: biến SEED_USER_PASSWORD
 *    (mặc định "Seed@2026"). Tài khoản này role "user", KHÔNG có quyền admin.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';

// ─── Cấu hình ────────────────────────────────────────────────────────────────
const DEFAULT_TARGETS = [
  { date: '2026-11-14', count: 57 },
  { date: '2026-11-15', count: 33 },
];

const SEED_PASSWORD = process.env.SEED_USER_PASSWORD || 'Seed@2026';
const BCRYPT_ROUNDS = 10;

// Ngày giờ đăng ký được rải trong khung giờ hoạt động (UTC) cho tự nhiên.
const DAY_START_HOUR = 6;
const DAY_END_HOUR = 22;

const FIRST_NAMES = [
  'Nguyễn Thị Hương', 'Trần Thị Mai', 'Lê Thị Lan', 'Phạm Thị Ngọc',
  'Hoàng Thị Hạnh', 'Vũ Thị Thảo', 'Đặng Thị Quỳnh', 'Bùi Thị Hồng',
  'Đỗ Thị Hương', 'Ngô Thị Lan Anh', 'Dương Thị Mai Chi', 'Lý Thị Hạnh',
  'Đinh Thị Nhung', 'Trịnh Thị Yến', 'Phan Thị Ánh', 'Mai Thị Bích',
];

const MALE_NAMES = [
  'Nguyễn Văn An', 'Trần Văn Bình', 'Lê Văn Cường', 'Phạm Văn Dũng',
  'Hoàng Văn Hà', 'Vũ Văn Huy', 'Đặng Văn Kiên', 'Bùi Văn Long',
];

const LOCATIONS = [
  'KCN PouYuen', 'KCN Tân Bình', 'KCN Long Hậu', 'KCN VSIP',
  'KCN Nhơn Trạch', 'KCN Bình Dương',
];

const OCCUPATIONS = [
  'May mặc', 'Đóng giày', 'Chế biến thực phẩm', 'Lắp ráp điện tử',
  'Thủy công', 'Nhân viên văn phòng',
];

const AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1494790108377-bec29f29330?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1550525811-e5869dd03032?auto=format&fit=crop&q=80&w=300',
  'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?auto=format&fit=crop&q=80&w=300',
];

// ─── Tiện ích ───────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');

/** Khoảng [00:00:00.000, 23:59:59.999] UTC của một ngày YYYY-MM-DD. */
function dayRange(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(`${dateStr}T23:59:59.999Z`);
  if (Number.isNaN(start.getTime())) {
    throw new Error(`Ngày không hợp lệ: "${dateStr}" (cần định dạng YYYY-MM-DD)`);
  }
  return { start, end };
}

/** Mốc thời gian ngẫu nhiên trong ngày (UTC), rải đều theo giờ hoạt động. */
function randomTimeInDay(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const minutes =
    (DAY_START_HOUR * 60) +
    Math.floor(Math.random() * (DAY_END_HOUR - DAY_START_HOUR) * 60);
  return new Date(start.getTime() + minutes * 60 * 1000);
}

/** Parse "2026-11-14:57" → { date: '2026-11-14', count: 57 }. */
function parseTarget(raw) {
  const [date, count] = String(raw).split(':');
  const n = Number.parseInt(count, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
    throw new Error(`Target không hợp lệ: "${raw}" (cần "YYYY-MM-DD:sốLượng")`);
  }
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`Số lượng không hợp lệ trong "${raw}"`);
  }
  return { date, count: n };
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

// ─── Script ──────────────────────────────────────────────────────────────────
const dryRun = process.argv.includes('--dry-run');
const withLogin = process.argv.includes('--with-login');

const targets = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map(parseTarget);

const TARGETS = targets.length ? targets : DEFAULT_TARGETS;

const seed = async () => {
  await connectDB();

  // Số liệu sẵn có để sinh phone / passportSerial không trùng.
  const usedPhones = new Set(await User.distinct('phone'));
  const usedSerials = new Set(await User.distinct('passportSerial'));

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);

  const report = [];
  let totalToCreate = 0;

  for (const target of TARGETS) {
    const { start, end } = dayRange(target.date);

    // Đếm user đăng ký trong ngày — khớp cách backend aggregate
    // ($dateToString format '%Y-%m-%d' mặc định theo UTC).
    const current = await User.countDocuments({
      createdAt: { $gte: start, $lte: end },
    });

    const missing = target.count - current;
    totalToCreate += Math.max(0, missing);

    report.push({
      date: target.date,
      current,
      target: target.count,
      missing: Math.max(0, missing),
      excess: Math.max(0, current - target.count),
    });
  }

  // ─── In kế hoạch ──────────────────────────────────────────────────────────
  console.log('\n📅 Kế hoạch seed đăng ký theo ngày (UTC)');
  console.log('─'.repeat(62));
  console.log(
    'Ngày'.padEnd(12) + 'Hiện tại'.padStart(10) + 'Mục tiêu'.padStart(10) + 'Sẽ tạo'.padStart(10)
  );
  console.log('─'.repeat(62));
  report.forEach((r) => {
    console.log(
      r.date.padEnd(12) +
        String(r.current).padStart(10) +
        String(r.target).padStart(10) +
        String(r.missing).padStart(10)
    );
  });
  console.log('─'.repeat(62));
  console.log(`Tổng số user sẽ tạo: ${totalToCreate}`);

  report
    .filter((r) => r.excess > 0)
    .forEach((r) => {
      console.log(
        `⚠️  ${r.date} đang có ${r.current} user (> mục tiêu ${r.target}). ` +
          'Script KHÔNG tự xoá — cần xử lý thủ công nếu muốn giảm.'
      );
    });

  if (dryRun) {
    console.log('\n🔍 --dry-run: không ghi vào database.\n');
    await disconnectDB();
    process.exit(0);
  }

  if (totalToCreate === 0) {
    console.log('\n✅ Đã đủ số lượng ở tất cả các ngày — không cần tạo thêm.\n');
    await disconnectDB();
    process.exit(0);
  }

  // ─── Tạo user ─────────────────────────────────────────────────────────────
  let created = 0;
  let phoneCursor = 0;
  let serialCursor = 0;

  for (const target of TARGETS) {
    const { start, end } = dayRange(target.date);
    const current = await User.countDocuments({
      createdAt: { $gte: start, $lte: end },
    });
    const missing = target.count - current;
    if (missing <= 0) continue;

    const docs = [];
    for (let i = 0; i < missing; i += 1) {
      const isMale = Math.random() < 0.25;
      const name = isMale
        ? MALE_NAMES[Math.floor(Math.random() * MALE_NAMES.length)]
        : FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];

      // SĐT: 0 + 9 số, dùng dải riêng 0970xxxxxx để dễ nhận ra là dữ liệu seed.
      const phone = makeUnique(usedPhones, () => {
        phoneCursor += 1;
        return `0970${String(100000 + phoneCursor).slice(-6)}`;
      });

      const passportSerial = makeUnique(usedSerials, () => {
        serialCursor += 1;
        return `LP-S${target.date.replace(/-/g, '')}-${String(serialCursor).padStart(3, '0')}`;
      });

      const createdAt = randomTimeInDay(target.date);

      docs.push({
        phone,
        name,
        passwordHash,
        age: 18 + Math.floor(Math.random() * 45),
        occupation: OCCUPATIONS[Math.floor(Math.random() * OCCUPATIONS.length)],
        gender: isMale ? 'male' : 'female',
        role: 'user',
        isActive: true,
        zaloVerified: Math.random() < 0.4,
        location: Math.random() < 0.5
          ? LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)]
          : '',
        avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
        passportSerial,
        lastLoginAt: withLogin ? createdAt : null,
        // createdAt/updatedAt đặt tay → mongoose giữ nguyên (initializeTimestamps
        // chỉ set khi field chưa có giá trị).
        createdAt,
        updatedAt: createdAt,
      });
    }

    const inserted = await User.insertMany(docs);
    created += inserted.length;
    console.log(`✅ ${target.date}: đã tạo ${inserted.length} user.`);
  }

  // ─── Xác nhận lại số liệu ──────────────────────────────────────────────────
  console.log('\n🔎 Kiểm tra lại sau khi seed:');
  for (const target of TARGETS) {
    const { start, end } = dayRange(target.date);
    const after = await User.countDocuments({
      createdAt: { $gte: start, $lte: end },
    });
    const ok = after === target.count ? '✅' : '⚠️ ';
    console.log(`   ${ok} ${target.date}: ${after} / ${target.count}`);
  }

  console.log(`\n🎉 Tổng cộng đã tạo ${created} user.`);
  console.log(`🔐 Mật khẩu chung cho các tài khoản seed: ${SEED_PASSWORD}`);
  console.log('   (role "user" — không có quyền admin)\n');

  await disconnectDB();
  process.exit(0);
};

seed().catch(async (err) => {
  console.error('\n❌ Lỗi:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
