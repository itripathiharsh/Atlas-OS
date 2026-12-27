export interface ChartPerson { id: string; managerId?: string | null }
export interface ChartNode<T> { person: T; x: number; y: number; reports: number; bossId: string | null }

export const NODE_WIDTH = 150;
export const NODE_HEIGHT = 138;
const COLUMN = NODE_WIDTH + 14;
const ROW = NODE_HEIGHT + 48;

/**
 * Places everybody under the person they report to, with each manager centred over their own people, so lines never cross.
 * x is the middle of a node and y is its top. Someone whose manager is not in the list starts a tree of their own.
 */
export function layoutOrgChart<T extends ChartPerson>(people: T[]): { nodes: ChartNode<T>[]; width: number; height: number } {
  const byId = new Map(people.map((p) => [p.id, p]));
  const reports = new Map<string, T[]>();
  const tops: T[] = [];
  for (const p of people) {
    if (p.managerId && p.managerId !== p.id && byId.has(p.managerId)) reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p]);
    else tops.push(p);
  }
  const size = (id: string) => reports.get(id)?.length ?? 0;
  // Trees with people in them come first, then anybody not placed under a manager yet.
  tops.sort((a, b) => Number(size(b.id) > 0) - Number(size(a.id) > 0));

  const nodes = new Map<string, ChartNode<T>>();
  let nextColumn = 0;
  let depthUsed = 0;
  const place = (person: T, depth: number, bossId: string | null): number => {
    const node: ChartNode<T> = { person, x: 0, y: depth * ROW, reports: size(person.id), bossId };
    nodes.set(person.id, node);
    depthUsed = Math.max(depthUsed, depth);
    const xs: number[] = [];
    for (const child of reports.get(person.id) ?? []) if (!nodes.has(child.id)) xs.push(place(child, depth + 1, person.id));
    node.x = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : nextColumn++ * COLUMN + COLUMN / 2;
    return node.x;
  };
  tops.forEach((p) => place(p, 0, null));
  // Two people set as each other's manager have no top, so start from whoever is left.
  people.forEach((p) => { if (!nodes.has(p.id)) place(p, 0, null); });

  return { nodes: [...nodes.values()], width: nextColumn * COLUMN, height: people.length ? depthUsed * ROW + NODE_HEIGHT : 0 };
}
