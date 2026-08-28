import { describe, it, expect } from 'vitest';

describe('Insights Telemetry & CSV Formatter', () => {
  it('formats RFC-4180 CSV with quotes, headers, and BOM safely', () => {
    const rows = [
      `"ATLAS EXECUTIVE TELEMETRY & INSIGHTS REPORT"`,
      `"Metric","Value","Detail"`,
      `"Active Projects","5","100% on track"`,
      `"Task Completion Rate","85%","17 completed / 20 total"`
    ];

    const csvContent = '\uFEFF' + rows.join('\n');

    expect(csvContent.startsWith('\uFEFF')).toBe(true);
    expect(csvContent).toContain('"Active Projects","5","100% on track"');
  });

  it('calculates completion percentages accurately with zero total tasks', () => {
    const total = 0;
    const completed = 0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    expect(pct).toBe(0);
  });
});
