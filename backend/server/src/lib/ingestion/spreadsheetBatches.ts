import { computeBatchIdentityKeys } from '../identity/normalizer';

export function groupRows<T>(rows: T[], keysFor: (row: T) => string[]): T[][] {
  const parents = rows.map((_, index) => index);
  function root(index: number) {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index]; }
    return index;
  }
  const seen = new Map<string, number>();
  rows.forEach((row, index) => {
    for (const key of keysFor(row)) {
      const previous = seen.get(key);
      if (previous !== undefined) parents[root(index)] = root(previous);
      seen.set(key, index);
    }
  });
  const groups = new Map<number, T[]>();
  rows.forEach((row, index) => {
    const key = root(index);
    const group = groups.get(key);
    if (group) group.push(row); else groups.set(key, [row]);
  });
  return [...groups.values()];
}
