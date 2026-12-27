import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { layoutOrgChart, NODE_WIDTH } from '../../src/lib/orgChart';
import { ALL_ROUTES } from '../../src/data/routeDirectory';

const p = (id: string, managerId: string | null = null) => ({ id, managerId });

describe('organisation chart', () => {
  it('puts each manager above the middle of their own people', () => {
    const { nodes } = layoutOrgChart([p('ceo'), p('a', 'ceo'), p('b', 'ceo'), p('a1', 'a'), p('b1', 'b'), p('a2', 'a')]);
    const at = Object.fromEntries(nodes.map((n) => [n.person.id, n]));
    expect(at.a.x).toBe((at.a1.x + at.a2.x) / 2);
    expect(at.b.x).toBe(at.b1.x);
    expect(at.ceo.x).toBe((at.a.x + at.b.x) / 2);
    expect(at.ceo.y).toBeLessThan(at.a.y);
    expect(at.a1.x < at.a2.x && at.a2.x < at.b1.x).toBe(true); // nobody sits between another manager's people
    expect(at.ceo.reports).toBe(2);
  });
  it('never puts two people in the same place', () => {
    const { nodes } = layoutOrgChart([p('ceo'), ...Array.from({ length: 40 }, (_, i) => p(`e${i}`, i < 5 ? 'ceo' : `e${i % 5}`))]);
    expect(nodes).toHaveLength(41);
    for (const a of nodes) for (const b of nodes) if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(NODE_WIDTH);
  });
  it('still shows everybody when managers are missing, wrong or in a loop', () => {
    const { nodes } = layoutOrgChart([p('lost', 'gone'), p('self', 'self'), p('x', 'y'), p('y', 'x')]);
    expect(nodes.map((n) => n.person.id).sort()).toEqual(['lost', 'self', 'x', 'y']);
    expect(nodes.filter((n) => n.bossId)).toHaveLength(1);
  });
  it('handles an empty company', () => {
    expect(layoutOrgChart([])).toEqual({ nodes: [], width: 0, height: 0 });
  });
});

describe('one page for people', () => {
  const read = (f: string) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8');
  it('has no second menu entry, and searching for organisation finds the Directory', () => {
    expect(read('src/components/Sidebar.tsx')).not.toContain("'/organisation'");
    expect(ALL_ROUTES.some((r) => r.path === '/organisation')).toBe(false);
    expect(ALL_ROUTES.find((r) => r.path === '/people')?.keywords).toContain('organisation');
  });
  it('keeps old links working', () => {
    expect(read('src/App.tsx')).toContain("'/organisation': '/people?view=chart'");
  });
});
