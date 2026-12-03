import { createRequest, createResponse } from 'node-mocks-http';

jest.mock('lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: jest.fn(),
  },
}));

jest.mock('lib/backoffice', () => ({
  requireBackofficePolicyV2: jest.fn(),
}));

import handler from 'pages/api/announcementBanner/update';
import { supabaseAdmin } from 'lib/supabaseAdmin';
import { requireBackofficePolicyV2 } from 'lib/backoffice';

const mockRequirePolicy = requireBackofficePolicyV2 as jest.Mock;
const mockFrom = supabaseAdmin.from as jest.Mock;

describe('PATCH /api/announcementBanner/update', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequirePolicy.mockResolvedValue({
      ok: true,
      user: { email: 'admin@test.com' },
    });
  });

  it('returns 405 when method is not PATCH', async () => {
    const req = createRequest({
      method: 'GET',
    });
    const res = createResponse();

    await handler(req, res);

    expect(res.statusCode).toBe(405);
  });

  it('returns 400 when id is missing', async () => {
    const req = createRequest({
      method: 'PATCH',
      body: { updates: { text: 'Hello' } },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res.statusCode).toBe(400);
  });

  it('returns 400 when updates is missing', async () => {
    const req = createRequest({
      method: 'PATCH',
      body: { id: '1' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res.statusCode).toBe(400);
  });

  it('returns 200 when banner is updated successfully', async () => {
    mockFrom.mockReturnValue({
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: {
                id: '1',
                text: 'Hello',
                is_visible: true,
                link_text: null,
                href: null,
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    const req = createRequest({
      method: 'PATCH',
      body: {
        id: '1',
        updates: { text: 'Hello', is_visible: true },
      },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res.statusCode).toBe(200);
  });

  describe('schedule fields', () => {
    const mockUpdateChain = (result: { data: unknown; error: unknown }) => {
      const update = jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue(result),
          }),
        }),
      });
      mockFrom.mockReturnValue({ update });
      return update;
    };

    const patch = async (updates: Record<string, unknown>) => {
      const req = createRequest({
        method: 'PATCH',
        body: { id: '1', updates },
      });
      const res = createResponse();
      await handler(req, res);
      return res;
    };

    it('stores start and end as UTC instants and passes the pause flag', async () => {
      const update = mockUpdateChain({ data: { id: '1' }, error: null });

      const res = await patch({
        starts_at: '2026-12-05T09:00:00-08:00',
        ends_at: '2026-12-10T17:00:00.000Z',
        schedule_paused: true,
      });

      expect(res.statusCode).toBe(200);
      expect(update).toHaveBeenCalledWith({
        starts_at: '2026-12-05T17:00:00.000Z',
        ends_at: '2026-12-10T17:00:00.000Z',
        schedule_paused: true,
      });
    });

    it('unpauses when both dates are cleared, returning the banner to manual', async () => {
      const update = mockUpdateChain({ data: { id: '1' }, error: null });

      const res = await patch({ starts_at: null, ends_at: null, text: 'Hi' });

      expect(res.statusCode).toBe(200);
      expect(update).toHaveBeenCalledWith({
        text: 'Hi',
        starts_at: null,
        ends_at: null,
        schedule_paused: false,
      });
    });

    it('leaves the schedule alone when an update does not mention it', async () => {
      const update = mockUpdateChain({ data: { id: '1' }, error: null });

      await patch({ is_visible: true });

      expect(update).toHaveBeenCalledWith({ is_visible: true });
    });

    it.each([
      [{ starts_at: 'next tuesday' }],
      [{ ends_at: 12345 }],
      [{ schedule_paused: 'yes' }],
    ])('rejects malformed input %j with 400', async (updates) => {
      const update = mockUpdateChain({ data: null, error: null });

      const res = await patch(updates);

      expect(res.statusCode).toBe(400);
      expect(update).not.toHaveBeenCalled();
    });

    it('rejects an end that is not after the start', async () => {
      const update = mockUpdateChain({ data: null, error: null });

      const res = await patch({
        starts_at: '2026-12-10T17:00:00.000Z',
        ends_at: '2026-12-10T17:00:00.000Z',
      });

      expect(res.statusCode).toBe(400);
      expect(update).not.toHaveBeenCalled();
    });

    it.each([
      ['announcement_banners_schedule_order', 'End must be after start'],
      [
        'announcement_banners_pause_needs_schedule',
        'Only a scheduled banner can be paused',
      ],
      ['announcement_banners_link_requires_href', 'Link text needs a link URL'],
      ['some_future_constraint', 'The banner could not be saved as entered'],
    ])(
      "maps the table's check constraint %s to a 400 that names the problem",
      async (constraint, message) => {
        mockUpdateChain({
          data: null,
          error: {
            code: '23514',
            message: `new row for relation "announcement_banners" violates check constraint "${constraint}"`,
          },
        });

        const res = await patch({ ends_at: '2026-12-01T00:00:00.000Z' });

        expect(res.statusCode).toBe(400);
        expect(res._getJSONData()).toEqual({ error: message });
      },
    );
  });

  it('returns 500 when database update fails', async () => {
    mockFrom.mockReturnValue({
      update: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'Database error' },
            }),
          }),
        }),
      }),
    });

    const req = createRequest({
      method: 'PATCH',
      body: {
        id: '1',
        updates: { text: 'Hello' },
      },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res.statusCode).toBe(500);
  });
});
