import { offsetDate, rangeLength } from './dashboardAnalysis.js';

export function stockPeriod(mode, anchor, today) {
  if (!Number.isFinite(rangeLength(anchor, anchor)) || anchor > today) return { from: '', to: '' };
  const date = new Date(anchor);
  let from = anchor, to = anchor;
  if (mode === 'Weekly') {
    from = offsetDate(anchor, -((date.getUTCDay() + 6) % 7));
    to = offsetDate(from, 6);
  } else if (mode === 'Monthly') {
    from = anchor.slice(0, 7) + '-01';
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    to = date.toISOString().slice(0, 10);
  }
  return { from, to: to > today ? today : to };
}
