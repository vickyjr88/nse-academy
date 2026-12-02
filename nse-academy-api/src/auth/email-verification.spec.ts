import { checkVerifyToken, makeVerifyToken, verifyTokenUserId } from './email-verification';

const NOW = Date.parse('2026-12-02T10:00:00Z');

describe('email verification token', () => {
  const token = makeVerifyToken('user1', 'Wanjiru@Example.com', 'secret', NOW);

  it('confirms the address it was made for, whatever its case', () => {
    expect(checkVerifyToken(token, 'wanjiru@example.com', 'secret', NOW + 1000)).toBe(true);
    expect(verifyTokenUserId(token)).toBe('user1');
  });
  it('does not confirm a different address, a different secret, or an edited token', () => {
    expect(checkVerifyToken(token, 'other@example.com', 'secret', NOW)).toBe(false);
    expect(checkVerifyToken(token, 'wanjiru@example.com', 'another', NOW)).toBe(false);
    expect(checkVerifyToken(token.replace('user1', 'user2'), 'wanjiru@example.com', 'secret', NOW)).toBe(false);
  });
  it('expires after a week', () => {
    expect(checkVerifyToken(token, 'wanjiru@example.com', 'secret', NOW + 6 * 86_400_000)).toBe(true);
    expect(checkVerifyToken(token, 'wanjiru@example.com', 'secret', NOW + 8 * 86_400_000)).toBe(false);
  });
  it('rejects rubbish without throwing', () => {
    for (const bad of ['', 'x', 'a.b.c', 'user1.123.short', undefined as unknown as string]) expect(checkVerifyToken(bad, 'a@b.c', 'secret', NOW)).toBe(false);
    expect(verifyTokenUserId('nonsense')).toBeNull();
  });
});
