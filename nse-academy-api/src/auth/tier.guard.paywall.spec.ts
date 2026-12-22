import { HttpException } from '@nestjs/common';
import { TierGuard } from './tier.guard';

function ctx(path: string) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user: { id: 'u1' }, path }) }),
  } as never;
}

describe('TierGuard records paywall hits', () => {
  it('records the feature a member was refused, and still refuses', async () => {
    const reflector = { getAllAndOverride: () => 'intermediary' };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ subscription: { tier: 'free', status: 'active' }, orgMembership: null }) } };
    const signals = { recordPaywallHit: jest.fn().mockResolvedValue(undefined) };
    const guard = new TierGuard(reflector as never, prisma as never, signals as never);
    await expect(guard.canActivate(ctx('/journal/trades'))).rejects.toBeInstanceOf(HttpException);
    expect(signals.recordPaywallHit).toHaveBeenCalledWith('u1', 'journal', 'intermediary');
  });

  it('records nothing for a member who has the plan', async () => {
    const reflector = { getAllAndOverride: () => 'intermediary' };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ subscription: { tier: 'premium', status: 'active' }, orgMembership: null }) } };
    const signals = { recordPaywallHit: jest.fn() };
    const guard = new TierGuard(reflector as never, prisma as never, signals as never);
    await expect(guard.canActivate(ctx('/journal/trades'))).resolves.toBe(true);
    expect(signals.recordPaywallHit).not.toHaveBeenCalled();
  });
});
