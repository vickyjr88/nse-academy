import * as crypto from 'crypto';
import { XService } from './x.service';

jest.mock('crypto', () => {
  const actual = jest.requireActual('crypto');
  return { ...actual, randomBytes: jest.fn(actual.randomBytes) };
});

// The worked example from X's "Creating a signature" documentation. It includes query/body parameters and characters that
// need percent-encoding, so it catches the common OAuth 1.0a mistakes.
describe('XService OAuth 1.0a signing', () => {
  const credentials = {
    apiKey: 'xvz1evFS4wEEPTGEFPHBog',
    apiSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
    accessToken: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
    accessTokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
  };
  const service = new XService({} as any, {} as any);
  const header = (method: string, url: string, query?: Record<string, string>) =>
    (service as any).createOAuthHeader(method, url, credentials, query) as string;

  afterEach(() => jest.restoreAllMocks());

  it('produces the signature published in the X documentation', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1318622958 * 1000);
    (crypto.randomBytes as jest.Mock).mockReturnValueOnce({ toString: () => 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg' });

    const result = header('POST', 'https://api.x.com/1.1/statuses/update.json', {
      include_entities: 'true',
      status: 'Hello Ladies + Gentlemen, a signed OAuth request!',
    });

    expect(result).toContain('oauth_signature="Ls93hJiZbQ3akF3HF3x1Bz8%2FzU4%3D"');
  });

  it('uses a new timestamp and nonce for every request', () => {
    const first = header('GET', 'https://api.twitter.com/2/users/me');
    const second = header('GET', 'https://api.twitter.com/2/users/me');
    const nonce = (h: string) => /oauth_nonce="([^"]+)"/.exec(h)![1];

    expect(nonce(first)).not.toEqual(nonce(second));
  });
});

describe('XService.updateCredential', () => {
  const update = jest.fn().mockResolvedValue({});
  const prisma = { socialMediaCredential: { findUnique: jest.fn().mockResolvedValue({ id: 'c1' }), update } };
  const encryption = { encrypt: (v: string) => `enc(${v})` };
  const service = new XService(prisma as any, encryption as any);

  beforeEach(() => update.mockClear());

  it('re-encrypts only the keys that were provided and clears the last-tested mark', async () => {
    await service.updateCredential('c1', { accessToken: ' new ', accessTokenSecret: '', apiKey: undefined });

    expect(update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { accessToken: 'enc(new)', lastTestedAt: null },
    });
  });

  it('keeps the last-tested mark when only the name changes', async () => {
    await service.updateCredential('c1', { accountName: 'Renamed' });

    expect(update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { accountName: 'Renamed' } });
  });

  it('turns a duplicate name into a 400', async () => {
    update.mockRejectedValueOnce({ code: 'P2002' });

    await expect(service.updateCredential('c1', { accountName: 'Taken' })).rejects.toThrow('already uses that name');
  });
});

describe('XService.sendTweet with many images', () => {
  const creds = { apiKey: 'k', apiSecret: 's', accessToken: 't', accessTokenSecret: 'ts' };
  const ids = ['m1', 'm2', 'm3', 'm4', 'm5'];

  function make(responses: (string | Error)[]) {
    const service = new XService({} as any, {} as any);
    const calls: any[] = [];
    let next = 0;
    jest.spyOn(service as any, 'xApi').mockImplementation(async (...args: any[]) => {
      calls.push(args[3].json);
      const r = responses[next++];
      if (r instanceof Error) throw r;
      return { data: { id: r } };
    });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    return { send: (media: string[], quote?: string) => (service as any).sendTweet(creds, 'Report text', media, quote) as Promise<string>, calls };
  }

  afterEach(() => jest.restoreAllMocks());

  it('posts all five cards in one post when X accepts them', async () => {
    const { send, calls } = make(['t1']);
    expect(await send(ids)).toBe('t1');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ text: 'Report text', media: { media_ids: ids } });
  });

  it('posts the first four and the fifth in a reply when X still says four', async () => {
    const { send, calls } = make([new Error('X API 400: You cannot attach more than 4 photos to a Post'), 'main', 'reply']);
    expect(await send(ids)).toBe('main');
    expect(calls).toHaveLength(3);
    expect(calls[1]).toMatchObject({ text: 'Report text', media: { media_ids: ids.slice(0, 4) } });
    expect(calls[1].reply).toBeUndefined();
    expect(calls[2]).toMatchObject({ text: "The rest of today's report.", media: { media_ids: ['m5'] }, reply: { in_reply_to_tweet_id: 'main' } });
  });

  it('keeps a quote on the main post only', async () => {
    const { send, calls } = make([new Error('X API 400: at most 4 media'), 'main', 'reply']);
    await send(ids, 'q9');
    expect(calls[1].quote_tweet_id).toBe('q9');
    expect(calls[2].quote_tweet_id).toBeUndefined();
  });

  it('does not retry with fewer images for any other refusal', async () => {
    const { send, calls } = make([new Error('X API 401: X did not recognise the keys')]);
    await expect(send(ids)).rejects.toThrow(/401/);
    expect(calls).toHaveLength(1);
  });

  it('does not retry when four or fewer were sent, whatever the error', async () => {
    const { send, calls } = make([new Error('X API 400: more than 4 media')]);
    await expect(send(ids.slice(0, 4))).rejects.toThrow(/more than 4/);
    expect(calls).toHaveLength(1);
  });

  it('lets a failure of the fallback itself through', async () => {
    const { send } = make([new Error('X API 400: at most 4 photos'), new Error('X API 403: Duplicate content')]);
    await expect(send(ids)).rejects.toThrow(/Duplicate/);
  });
});

describe('XService.describeXError', () => {
  const service = new XService({} as any, {} as any);
  const describe_ = (status: number, body: unknown) => (service as any).describeXError({ response: { status, data: body } }) as string;

  it('says what to do when X reports that API credits are used up', () => {
    const m = describe_(402, { title: 'CreditsDepleted', detail: 'credits depleted' });
    expect(m).toContain('X API 402: credits depleted');
    expect(m).toMatch(/credits are used up/);
    expect(m).toMatch(/Add credits in the X developer console/);
  });

  it('keeps other errors as X wrote them', () => {
    expect(describe_(403, { detail: 'Duplicate content' })).toBe('X API 403: Duplicate content');
  });
});
