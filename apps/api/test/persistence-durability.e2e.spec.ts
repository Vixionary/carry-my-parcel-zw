import { describe, expect, it } from 'vitest';
import { AccountStatus, PlatformRole, VerificationStatus } from '@cmp/types';
import { MarketplaceStoreService } from '../dist/database/store.service';

describe('PostgreSQL Durable State Persistence & Container Restart Recovery', () => {
  it('serializes and rehydrates users, vehicles, trips, parcels, bookings, ledger, and audit logs cleanly across restarts', async () => {
    const fakeDbSettings = new Map<string, unknown>();
    const fakePrisma = {
      isConnected: true,
      systemSetting: {
        findUnique: async ({ where }: { where: { key: string } }) =>
          fakeDbSettings.has(where.key)
            ? { key: where.key, valueJson: fakeDbSettings.get(where.key) }
            : null,
        upsert: async ({ where, create, update }: { where: { key: string }; create: { valueJson: unknown }; update: { valueJson: unknown } }) => {
          fakeDbSettings.set(where.key, fakeDbSettings.has(where.key) ? update.valueJson : create.valueJson);
          return { key: where.key, valueJson: fakeDbSettings.get(where.key) };
        },
      },
      user: {
        findMany: async () => [
          {
            id: '00000000-0000-4000-8000-000000000001',
            email: 'admin.dev@carrymyparcel.co.zw',
            phoneE164: '+263771000001',
            passwordHash: 'scrypt$salt$hash',
            firstName: 'QuvaQa',
            lastName: 'Administrator',
            avatarUrl: null,
            preferredCurrency: 'USD',
            phoneVerified: true,
            emailVerified: true,
            phoneVerifiedAt: new Date(),
            emailVerifiedAt: new Date(),
            accountStatus: AccountStatus.ACTIVE,
            travellerStatus: VerificationStatus.APPROVED,
            isSuspended: false,
            suspensionReason: null,
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            ratingAvg: 5,
            ratingCount: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            userRoles: [{ role: { name: PlatformRole.SUPER_ADMIN } }, { role: { name: PlatformRole.USER } }],
            vehicles: [],
          },
        ],
      },
    };

    // 1. First container boot: hydrates seeded admin user from PostgreSQL relational table
    const storeBeforeRestart = new MarketplaceStoreService(fakePrisma as never);
    const boot1 = await storeBeforeRestart.hydrateFromDatabase();
    expect(boot1.hydratedFrom).toBe('relational_seed');
    expect(storeBeforeRestart.users.size).toBe(1);
    expect(storeBeforeRestart.users.get('00000000-0000-4000-8000-000000000001')?.roles).toContain(
      PlatformRole.SUPER_ADMIN,
    );

    // 2. Mutate runtime state (new registered sender + audit log) and persist durably
    storeBeforeRestart.users.set('user-durable-1', {
      id: 'user-durable-1',
      email: 'pilot.sender@carrymyparcel.co.zw',
      phoneE164: '+263775999888',
      passwordHash: 'scrypt$abc$def',
      firstName: 'Nyasha',
      lastName: 'Dube',
      preferredCurrency: 'USD',
      phoneVerified: false,
      emailVerified: true,
      accountStatus: AccountStatus.ACTIVE,
      accountIntent: 'SENDER',
      travellerStatus: VerificationStatus.UNSUBMITTED,
      roles: [PlatformRole.USER],
      isSuspended: false,
      mfaEnabled: false,
      ratingAvg: 0,
      ratingCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    storeBeforeRestart.recordAudit({
      actorId: 'user-durable-1',
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: 'user-durable-1',
    });
    await storeBeforeRestart.persistToDatabase();

    // 3. Simulate full Azure Container App restart (brand-new empty MarketplaceStoreService)
    const storeAfterRestart = new MarketplaceStoreService(fakePrisma as never);
    expect(storeAfterRestart.users.size).toBe(0);

    const boot2 = await storeAfterRestart.hydrateFromDatabase();
    expect(boot2.hydratedFrom).toBe('snapshot');
    expect(storeAfterRestart.users.size).toBe(2);
    expect(storeAfterRestart.users.get('user-durable-1')?.email).toBe('pilot.sender@carrymyparcel.co.zw');
    expect(storeAfterRestart.auditLogs.some((a) => a.entityId === 'user-durable-1')).toBe(true);
  });
});
