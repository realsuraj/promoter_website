import { months, pad, filterRows } from './fieldCalendar.js';

export function fieldSummary(data, year, asm) {
  const travel = filterRows(data.travel.rows, { asm });
  const visibility = filterRows(data.visibility.rows, { asm });
  const activity = months.map((month, i) => {
    const key = year + '-' + pad(i + 1);
    const overlaps = row => row.start.slice(0,7) <= key && row.end.slice(0,7) >= key;
    return { month, travel: travel.filter(overlaps).length, visibility: visibility.filter(overlaps).length };
  });
  return { travel, visibility, activity,
    cities: new Set([...travel,...visibility].map(r => r.city.trim().toLowerCase())).size,
    live: visibility.filter(r => r.status === 'Live').length };
}

export function financeMonths(rows,year) {
  const byMonth = new Map(rows.map(r => [r.month,r]));
  return months.map((month,i) => ({...byMonth.get(year+'-'+pad(i+1)), month}));
}
