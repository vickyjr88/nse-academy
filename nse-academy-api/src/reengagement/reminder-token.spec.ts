import { reminderOptOutParts, reminderToken, verifyReminderToken } from './reminder-token';

describe('reminder opt-out link', () => {
  it('accepts its own token and rejects others', () => {
    const t = reminderToken('u1', 's3cret');
    expect(verifyReminderToken('u1', t, 's3cret')).toBe(true);
    expect(verifyReminderToken('u2', t, 's3cret')).toBe(false);
    expect(verifyReminderToken('u1', t, 'other')).toBe(false);
    expect(verifyReminderToken('u1', 'short', 's3cret')).toBe(false);
  });

  it('is not the digest token, so one link cannot switch off the other email', () => {
    const { digestToken } = jest.requireActual('../market-report/digest');
    expect(reminderToken('u1', 's')).not.toBe(digestToken('u1', 's'));
  });

  it('builds the footer and the one-click headers from the site and API addresses', () => {
    const get = (k: string) => ({ SITE_URL: 'https://nseacademy.co.ke', JWT_SECRET: 'j' } as Record<string, string>)[k];
    const p = reminderOptOutParts('u1', get);
    expect(p.footNoteText).toContain('https://nseacademy.co.ke/reminders/unsubscribe?u=u1&t=');
    expect(p.headers['List-Unsubscribe']).toMatch(/^<https:\/\/api\.nseacademy\.co\.ke\/public\/reminders\/unsubscribe\?u=u1&t=[0-9a-f]{32}>$/);
    expect(p.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
});
