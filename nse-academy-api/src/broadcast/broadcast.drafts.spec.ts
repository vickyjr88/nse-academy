import { NotFoundException } from '@nestjs/common';
import { BroadcastService } from './broadcast.service';

function make() {
  const rows = new Map<string, any>();
  const prisma: any = {
    broadcastDraft: {
      findMany: jest.fn(async () => [...rows.values()]),
      findUnique: jest.fn(async ({ where }: any) => rows.get(where.id) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `d${rows.size + 1}`, ...data };
        rows.set(row.id, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => Object.assign(rows.get(where.id), data)),
      delete: jest.fn(async ({ where }: any) => rows.delete(where.id)),
    },
    broadcastCampaign: { create: jest.fn(), findFirst: jest.fn() },
  };
  const brevo: any = { createCampaign: jest.fn(), sendCampaignNow: jest.fn() };
  const svc = new BroadcastService(prisma, brevo, { get: jest.fn() } as never);
  return { svc, prisma, brevo };
}

const dto = { name: '  Download the app  ', subject: '  Take NSE Academy with you ', htmlContent: '<p>Hello there</p>' };

describe('BroadcastService drafts', () => {
  it('saves a draft without sending anything or building an audience', async () => {
    const { svc, brevo, prisma } = make();
    const d = await svc.createDraft(dto);
    expect(d).toMatchObject({ name: 'Download the app', subject: 'Take NSE Academy with you', htmlContent: '<p>Hello there</p>', tier: null, tagId: null });
    expect(brevo.createCampaign).not.toHaveBeenCalled();
    expect(brevo.sendCampaignNow).not.toHaveBeenCalled();
    expect(prisma.broadcastCampaign.create).not.toHaveBeenCalled();
  });

  it('keeps the audience choice with the draft', async () => {
    const { svc } = make();
    const d = await svc.createDraft({ ...dto, tier: 'free', tagId: 'tag1' });
    expect(d).toMatchObject({ tier: 'free', tagId: 'tag1' });
  });

  it('lists, edits and deletes a draft', async () => {
    const { svc } = make();
    const d = await svc.createDraft(dto);
    expect(await svc.listDrafts()).toHaveLength(1);
    expect(await svc.updateDraft(d.id, { ...dto, subject: 'New subject' })).toMatchObject({ subject: 'New subject' });
    expect(await svc.deleteDraft(d.id)).toEqual({ deleted: true });
    expect(await svc.listDrafts()).toHaveLength(0);
  });

  it('says so when a draft does not exist', async () => {
    const { svc } = make();
    await expect(svc.updateDraft('nope', dto)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.deleteDraft('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
