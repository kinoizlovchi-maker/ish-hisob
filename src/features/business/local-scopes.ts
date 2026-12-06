import { localStorage } from '@/data/storage/asyncStorage';
import { serialQueue } from '@/data/storage/keyValue';
import { accountStoragePrefix, type AccountIdentity } from '@/data/storage/scoped';

const run = serialQueue();
const validOrganization = (value: unknown): value is string =>
  typeof value === 'string' && /^org_[A-Za-z0-9_-]{1,120}$/.test(value);
const key = (account: AccountIdentity) => accountStoragePrefix(account) + 'organization-scopes.v1';

export async function localOrganizationScopes(account: AccountIdentity) {
  const value: unknown = JSON.parse(await localStorage.get(key(account)) ?? '[]');
  if (!Array.isArray(value) || !value.every(validOrganization)) throw new Error('Invalid organization scope registry.');
  return value;
}

export function rememberOrganizationScope(account: AccountIdentity, organization: string) {
  return run(async () => {
    if (!validOrganization(organization)) throw new Error('Invalid organization scope.');
    const existing = await localOrganizationScopes(account);
    if (!existing.includes(organization)) await localStorage.set(key(account), JSON.stringify([...existing, organization]));
  });
}
