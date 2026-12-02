import { Logger } from '@nestjs/common';
import { AdminNotifierService } from './admin-notifier.service';

function make(result: unknown) {
  const brevo = { sendTransactional: jest.fn().mockResolvedValue(result) };
  const config = { get: jest.fn((k: string) => (k === 'ADMIN_NOTIFY_EMAIL' ? 'admin@x.test' : undefined)) };
  return { service: new AdminNotifierService(brevo as never, config as never), brevo };
}
const alert = { subject: 'Needs action: tokens', eyebrow: 'Health', heading: 'h', bodyText: ['t'] };

describe('AdminNotifierService, a send that is refused', () => {
  let error: jest.SpyInstance;
  beforeEach(() => {
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => error.mockRestore());

  it('says so in the log, with the reason, instead of passing silently', async () => {
    const { service } = make({ sent: false, blocked: false, reason: 'Brevo 402: not enough credits' });
    await expect(service.notify(alert)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('was NOT sent: Brevo 402: not enough credits'));
  });
  it('stays quiet when the alert left', async () => {
    const { service } = make({ sent: true });
    await service.notify(alert);
    expect(error).not.toHaveBeenCalled();
  });
  it('still never throws into the caller when sending itself blows up', async () => {
    const { service, brevo } = make({ sent: true });
    brevo.sendTransactional.mockRejectedValue(new Error('network'));
    await expect(service.notify(alert)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('network'));
  });
});
