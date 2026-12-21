// The first eight series follow the application theme; additional series remain distinguishable.
export function dashboardChartColor(index) {
  return index < 8
    ? `var(--dashboard-series-${index + 1})`
    : `hsl(${(index * 137.5) % 360} 42% 53%)`;
}
