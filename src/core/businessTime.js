export const BUSINESS_ZONE = 'Asia/Kolkata';
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dateKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeKey = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const displayDate = new Intl.DateTimeFormat('en-IN', { timeZone: BUSINESS_ZONE, dateStyle: 'medium' });

export const businessDateKey = (value = Date.now()) => {
  const parts = Object.fromEntries(dateKey.formatToParts(value).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
};

export function saleTimestamp(sale) {
  if (typeof sale.createdAt !== 'string' || sale.createdAt.length <= 10) return NaN;
  // Older API records without an offset still store UTC.
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(sale.createdAt) ? sale.createdAt : sale.createdAt + 'Z');
}

export function saleDateKey(sale, timestamp = saleTimestamp(sale)) {
  return Number.isFinite(timestamp) ? businessDateKey(timestamp) : String(sale.date || sale.createdAt || '').slice(0, 10);
}

export function saleTimeKey(sale, timestamp = saleTimestamp(sale)) {
  return Number.isFinite(timestamp) ? timeKey.format(timestamp) : String(sale.time || '').slice(0, 5);
}

export function saleDisplayDate(sale) {
  const timestamp = saleTimestamp(sale);
  return Number.isFinite(timestamp) ? displayDate.format(timestamp) : saleDateKey(sale, timestamp);
}
