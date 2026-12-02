import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { makeVerifyToken } from './email-verification';

function make(user: { id: string; email: string; name: string; emailVerifiedAt: Date | null } | null) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const brevo = { sendTransactional: jest.fn().mockResolvedValue({ sent: true }) };
  const config = { get: jest.fn((k: string) => (k === 'JWT_SECRET' ? 'secret' : k === 'WEB_URL' ? 'https://x.test' : undefined)) };
  const service = new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never, brevo as never, config as never);
  return { service, prisma, brevo };
}
const member = { id: 'u1', email: 'wanjiru@example.com', name: 'Wanjiru Kamau', emailVerifiedAt: null };

describe('AuthService email confirmation', () => {
  it('confirms the address from a genuine link, once', async () => {
    const { service, prisma } = make(member);
    const token = makeVerifyToken('u1', 'wanjiru@example.com', 'secret');
    await expect(service.verifyEmail(token)).resolves.toEqual({ verified: true });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { emailVerifiedAt: expect.any(Date) } });
  });
  it('is harmless to confirm twice', async () => {
    const { service, prisma } = make({ ...member, emailVerifiedAt: new Date() });
    await expect(service.verifyEmail(makeVerifyToken('u1', 'wanjiru@example.com', 'secret'))).resolves.toEqual({ verified: true });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('refuses a link made for another address, an unknown member and rubbish', async () => {
    const { service, prisma } = make(member);
    await expect(service.verifyEmail(makeVerifyToken('u1', 'someone@else.com', 'secret'))).rejects.toThrow(BadRequestException);
    await expect(service.verifyEmail('rubbish')).rejects.toThrow(BadRequestException);
    await expect(make(null).service.verifyEmail(makeVerifyToken('u1', 'a@b.c', 'secret'))).rejects.toThrow(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('sends the confirmation email with a link that confirms, to the member\'s own address', async () => {
    const { service, brevo } = make(member);
    await service.sendVerificationEmail('u1', 'wanjiru@example.com', 'Wanjiru Kamau');
    const mail = brevo.sendTransactional.mock.calls[0][0];
    expect(mail.to.email).toBe('wanjiru@example.com');
    expect(mail.subject).toMatch(/Confirm your email/);
    const link = /https:\/\/x\.test\/auth\/verify-email\/([^"'\s<]+)/.exec(mail.textContent)!;
    expect(link).toBeTruthy();
    const { service: s2 } = make(member);
    await expect(s2.verifyEmail(decodeURIComponent(link[1]))).resolves.toEqual({ verified: true });
  });
  it('never throws when the email cannot be sent', async () => {
    const { service, brevo } = make(member);
    brevo.sendTransactional.mockRejectedValue(new Error('down'));
    await expect(service.sendVerificationEmail('u1', 'a@b.c', 'N')).resolves.toBeUndefined();
  });
  it('resends only to someone still unconfirmed', async () => {
    const todo = make(member);
    await expect(todo.service.resendVerification('u1')).resolves.toEqual({ verified: false });
    expect(todo.brevo.sendTransactional).toHaveBeenCalledTimes(1);
    const done = make({ ...member, emailVerifiedAt: new Date() });
    await expect(done.service.resendVerification('u1')).resolves.toEqual({ verified: true });
    expect(done.brevo.sendTransactional).not.toHaveBeenCalled();
    await expect(make(null).service.resendVerification('u1')).rejects.toThrow(UnauthorizedException);
  });
});
