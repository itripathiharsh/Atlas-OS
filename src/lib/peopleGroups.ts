/** How many people share each name, biggest first. Past `most` groups the rest stand together. */
export function groupCounts(names: string[], most = 7): { label: string; count: number }[] {
  const tally = new Map<string, number>();
  names.forEach((n) => tally.set(n, (tally.get(n) ?? 0) + 1));
  const all = [...tally].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  if (all.length <= most) return all;
  return [...all.slice(0, most - 1), { label: 'Others', count: all.slice(most - 1).reduce((s, g) => s + g.count, 0) }];
}
