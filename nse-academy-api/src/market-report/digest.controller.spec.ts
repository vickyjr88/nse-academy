import { BadRequestException } from '@nestjs/common';
import { PublicDigestController } from './digest.controller';

describe('PublicDigestController.unsubscribe', () => {
  const make = (ok: boolean) => {
    const digest = { unsubscribe: jest.fn().mockResolvedValue(ok) };
    return { controller: new PublicDigestController(digest as never), digest };
  };

  it('takes u and t from the body, as the website\'s page sends them', async () => {
    const { controller, digest } = make(true);
    await expect(controller.unsubscribe({ u: 'm1', t: 'tok' }, {})).resolves.toEqual({ enabled: false });
    expect(digest.unsubscribe).toHaveBeenCalledWith('m1', 'tok');
  });
  it('takes them from the query string, as a mail app\'s one-click Unsubscribe sends them', async () => {
    const { controller, digest } = make(true);
    await controller.unsubscribe({}, { u: 'm1', t: 'tok' });
    expect(digest.unsubscribe).toHaveBeenCalledWith('m1', 'tok');
  });
  it('refuses a link that is not genuine, and one with nothing in it', async () => {
    await expect(make(false).controller.unsubscribe({ u: 'm1', t: 'bad' }, {})).rejects.toThrow(BadRequestException);
    const { controller, digest } = make(true);
    await expect(controller.unsubscribe({}, {})).rejects.toThrow(BadRequestException);
    expect(digest.unsubscribe).not.toHaveBeenCalled();
  });
});
