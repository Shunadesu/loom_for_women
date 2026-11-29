/**
 * Helper xử lý "kỳ" (granularity) cho các báo cáo thống kê theo thời gian.
 *
 * Dùng chung cho:
 *   - adminVisitController  — thống kê lượt truy cập
 *   - adminController       — thống kê người dùng
 *
 * Cách dùng:
 *   const { from, to, periods } = resolveRange('day');
 *   const rows = fillPeriods(periods, rawRows, ['count']);
 */

/** Cấu hình kỳ: định dạng dateToString + số lượng kỳ mặc định. */
export const GRANULARITIES = {
  day: { format: '%Y-%m-%d', days: 30 },
  month: { format: '%Y-%m', months: 12 },
  year: { format: '%Y', years: 3 },
};

/** Chuẩn hoá granularity đầu vào — luôn trả về key hợp lệ. */
export function normalizeGranularity(value) {
  return GRANULARITIES[value] ? value : 'day';
}

const pad = (n) => String(n).padStart(2, '0');

/** Chuẩn hoá ngày về 00:00:00 UTC của ngày đó. */
export const startOfUtcDay = (d) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Cuối ngày (23:59:59.999 UTC). */
export const endOfUtcDay = (d) =>
  new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999)
  );

/**
 * Sinh danh sách kỳ liên tục từ `from` đến `to` (theo granularity).
 * @returns {string[]}
 */
export function buildPeriods(from, to, granularity) {
  const periods = [];
  const cursor = new Date(from.getTime());

  if (granularity === 'day') {
    while (cursor <= to) {
      periods.push(
        `${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`
      );
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return periods;
  }

  if (granularity === 'month') {
    cursor.setUTCDate(1);
    cursor.setUTCHours(0, 0, 0, 0);
    while (cursor <= to) {
      periods.push(`${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}`);
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return periods;
  }

  cursor.setUTCMonth(0, 1);
  cursor.setUTCHours(0, 0, 0, 0);
  while (cursor <= to) {
    periods.push(String(cursor.getUTCFullYear()));
    cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
  }
  return periods;
}

/**
 * Điền các kỳ bị thiếu bằng 0 để biểu đồ liền mạch (không "nhảy" khi thiếu ngày).
 * @param {string[]} periods - danh sách kỳ đầy đủ
 * @param {Array<object>} rows - kết quả aggregate đã group (mỗi row có `period`)
 * @param {string[]} [valueKeys] - các field số cần điền 0
 */
export function fillPeriods(periods, rows, valueKeys = ['count']) {
  const map = new Map(rows.map((r) => [r.period, r]));
  return periods.map((p) => {
    const row = map.get(p);
    const out = { period: p };
    valueKeys.forEach((vk) => {
      out[vk] = row ? Number(row[vk]) || 0 : 0;
    });
    return out;
  });
}

/** Parse chuỗi ngày (ISO) — trả về `fallback` nếu không hợp lệ. */
export function parseDateInput(value, fallback) {
  if (!value) return fallback;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

/**
 * Chuyển 1 chuỗi kỳ (period) thành khoảng thời gian tương ứng.
 *
 * Dùng cho drill-down (click vào cột biểu đồ → xem danh sách chi tiết):
 * kỳ trên biểu đồ và khoảng thời gian dùng để query phải khớp nhau.
 *
 * @param {'day'|'month'|'year'} granularity
 * @param {string} period - '2026-11-29' | '2026-11' | '2026'
 * @returns {{ from: Date, to: Date } | null} - null nếu period không hợp lệ
 */
export function resolvePeriodRange(granularity, period) {
  const key = normalizeGranularity(granularity);
  const raw = String(period || '').trim();

  if (key === 'day') {
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const [, y, mo, d] = m;
    const from = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
    if (Number.isNaN(from.getTime())) return null;
    return { from, to: endOfUtcDay(from) };
  }

  if (key === 'month') {
    const m = raw.match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const [, y, mo] = m;
    const year = Number(y);
    const monthIndex = Number(mo) - 1;
    if (monthIndex < 0 || monthIndex > 11) return null;
    const from = new Date(Date.UTC(year, monthIndex, 1));
    // Ngày 0 của tháng sau = ngày cuối tháng hiện tại.
    const to = endOfUtcDay(new Date(Date.UTC(year, monthIndex + 1, 0)));
    return { from, to };
  }

  const m = raw.match(/^(\d{4})$/);
  if (!m) return null;
  const year = Number(m[1]);
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: endOfUtcDay(new Date(Date.UTC(year, 11, 31))),
  };
}

/**
 * Tính khoảng thời gian mặc định theo granularity.
 * Trả về { from, to, periods } — `to` là CUỐI ngày để không mất dữ liệu hôm nay.
 */
export function resolveRange(granularity, fromInput, toInput) {
  const key = normalizeGranularity(granularity);
  const conf = GRANULARITIES[key];
  const now = new Date();

  const defaultTo = endOfUtcDay(now);
  const defaultFrom = startOfUtcDay(now);
  if (conf.days > 0) {
    // Lùi về (days - 1) ngày trước để tổng số kỳ = days
    defaultFrom.setUTCDate(defaultFrom.getUTCDate() - (conf.days - 1));
  }
  if (conf.months > 0) {
    // Set ngày về 1 TRƯỚC khi lùi tháng để tránh tràn ngày (vd 31/07 → tháng không có 31 ngày)
    defaultFrom.setUTCDate(1);
    defaultFrom.setUTCMonth(defaultFrom.getUTCMonth() - (conf.months - 1));
  }
  if (conf.years > 0) {
    defaultFrom.setUTCDate(1);
    defaultFrom.setUTCMonth(0, 1);
    defaultFrom.setUTCFullYear(defaultFrom.getUTCFullYear() - (conf.years - 1));
  }

  const from = startOfUtcDay(parseDateInput(fromInput, defaultFrom));
  const to = endOfUtcDay(parseDateInput(toInput, defaultTo));

  return { from, to, periods: buildPeriods(from, to, key) };
}
