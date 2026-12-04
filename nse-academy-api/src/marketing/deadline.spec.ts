import { settleWithin } from './deadline';

const later = <T>(value: T, ms: number) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe('settleWithin', () => {
  it('returns every result, in order, when all finish in time', async () => {
    const out = await settleWithin([later('a', 20), later('b', 5), later('c', 10)], 500, (i) => `pending ${i}`);
    expect(out).toEqual(['a', 'b', 'c']);
  });

  it('reports a job that is still running as pending, and does not wait for it', async () => {
    const started = Date.now();
    const out = await settleWithin([later('fast', 5), later('slow', 2000)], 60, (i) => `pending ${i}`);
    expect(out).toEqual(['fast', 'pending 1']);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('lets the slow job finish in the background', async () => {
    let finished = false;
    const slow = later('x', 80).then((v) => {
      finished = true;
      return v;
    });
    await settleWithin([slow], 10, () => 'pending');
    expect(finished).toBe(false);
    await slow;
    expect(finished).toBe(true);
  });

  it('treats a job that rejects as pending instead of failing the whole request', async () => {
    const out = await settleWithin([Promise.reject(new Error('boom')), later('ok', 5)], 100, (i) => `pending ${i}`);
    expect(out).toEqual(['pending 0', 'ok']);
  });

  it('handles no jobs', async () => {
    expect(await settleWithin([], 10, () => 'p')).toEqual([]);
  });
});
