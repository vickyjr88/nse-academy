import { StrapiArticlesService } from './strapi-articles.service';

const input = { title: 'T', slug: 't-1', excerpt: 'E', body: 'B', category: 'Daily Update', readTimeMinutes: 3, tags: ['a', 'b'], mode: 'publish' as const };
const svc = (env: Record<string, string>) => new StrapiArticlesService({ get: (k: string) => env[k] } as never);

describe('StrapiArticlesService', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('prefers the dedicated write token and falls back to the shared one', () => {
    expect(svc({ CMS_WRITE_TOKEN: 'w', CMS_API_TOKEN: 's' }).tokenName()).toBe('CMS_WRITE_TOKEN');
    expect(svc({ CMS_API_TOKEN: 's' }).tokenName()).toBe('CMS_API_TOKEN');
    expect(svc({}).configured()).toBe(false);
  });

  it('creates a published article with the right fields and returns its document id', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 201, json: async () => ({ data: { documentId: 'doc9' } }) }));
    global.fetch = fetchMock as never;
    const r = await svc({ CMS_URL: 'http://cms:1337/', CMS_WRITE_TOKEN: 'w' }).create(input);
    expect(r).toEqual({ documentId: 'doc9' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://cms:1337/api/articles?status=published');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer w');
    expect(JSON.parse(init.body as string).data).toMatchObject({ title: 'T', slug: 't-1', category: 'Daily Update', author_name: 'NSE Academy', read_time_minutes: 3, tags: 'a, b', is_premium: false });
  });

  it('creates a draft when asked to', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 201, json: async () => ({ data: { documentId: 'd' } }) }));
    global.fetch = fetchMock as never;
    await svc({ CMS_WRITE_TOKEN: 'w' }).create({ ...input, mode: 'draft' });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('status=draft');
  });

  it('says in the CMS\'s own words why it refused', async () => {
    global.fetch = (async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Forbidden' } }) })) as never;
    await expect(svc({ CMS_WRITE_TOKEN: 'w' }).create(input)).rejects.toThrow(/HTTP 403.*Forbidden/);
  });

  it('refuses to try without a token', async () => {
    await expect(svc({}).create(input)).rejects.toThrow(/CMS_WRITE_TOKEN is not set/);
  });

  it('reads a company description, and gives null rather than failing', async () => {
    global.fetch = (async () => ({ ok: true, json: async () => ({ data: [{ description: ' Telco. ' }] }) })) as never;
    expect(await svc({}).companyDescription('SCOM')).toBe('Telco.');
    global.fetch = (async () => { throw new Error('down'); }) as never;
    expect(await svc({}).companyDescription('SCOM')).toBeNull();
  });
});
