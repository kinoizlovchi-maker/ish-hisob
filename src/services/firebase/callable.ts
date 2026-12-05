import type { AccountIdentity } from '@/data/storage/scoped';

export type Caller = <T>(name: string, data: unknown) => Promise<T>;
export async function openAccountCaller(_account: AccountIdentity): Promise<Caller | null> {
  return null;
}
