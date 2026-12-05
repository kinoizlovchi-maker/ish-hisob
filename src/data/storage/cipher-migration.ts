export interface Entry {
  key: string;
  value: string;
}

export function eligibleStorageKey(key: string) {
  return key.startsWith('ishhisob:') || key.startsWith('ishhisob.account.');
}

export async function copyAndVerify(
  entries: readonly Entry[],
  write: (row: Entry) => Promise<void>,
  read: (key: string) => Promise<string | null>,
) {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.key)) throw new Error('Duplicate migration key.');
    seen.add(entry.key);
    const existing = await read(entry.key);
    if (existing !== null && existing !== entry.value) throw new Error('Conflicting encrypted record.');
    if (existing === null) await write(entry);
  }
  for (const entry of entries) {
    if (await read(entry.key) !== entry.value) throw new Error('Encrypted copy verification failed.');
  }
  return seen.size;
}
