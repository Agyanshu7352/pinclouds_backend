import { computeBatchIdentityKeys } from '../identity/normalizer';

/** Keep rows connected by any identity key together, including bridge rows. */
export function groupRows<T>(rows: T[], keysFor: (row: T) => string[]): T[][] {
  const parents = rows.map((_, index) => index);
  function root(index: number) {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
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
    if (group) group.push(row);
    else groups.set(key, [row]);
  });
  return [...groups.values()];
}

interface SpreadsheetRow {
  name?: string;
  email?: string;
  phone?: string;
  profileUrl?: string;
  location?: string;
  company?: string;
}

export function planSpreadsheetBatches<T extends SpreadsheetRow>(rows: T[]): T[][] {
  const groups = groupRows(rows, row => computeBatchIdentityKeys({
    fullName: row.name, email: row.email, phone: row.phone, linkedinUrl: row.profileUrl,
    city: row.location?.split(',')[0]?.trim(), company: row.company,
  }));
  const batches: T[][] = [];
  let batch: T[] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const group of groups) {
    const size = encoder.encode(JSON.stringify(group)).length;
    // Leave room for the filename and options inside the API's 4 MiB limit.
    if (size > 3 * 1024 * 1024 || group.length > 5000) {
      throw new Error('One group of matching candidates exceeds the import limit. Consolidate its duplicate rows.');
    }
    if (batch.length && (batch.length + group.length > 100 || bytes + size > 3 * 1024 * 1024)) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(...group);
    bytes += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
