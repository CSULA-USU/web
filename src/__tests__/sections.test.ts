import type { NextApiRequest, NextApiResponse } from 'next';
import { createRequest, createResponse } from 'node-mocks-http';

jest.mock('lib/supabaseAdmin', () => ({
  supabaseAdmin: { from: jest.fn() },
}));
jest.mock('lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import handler from 'pages/api/sections';
import { supabaseAdmin } from 'lib/supabaseAdmin';
import { supabase } from 'lib/supabase';

const mockAdminFrom = supabaseAdmin.from as jest.Mock;
const mockPublicFrom = supabase.from as jest.Mock;

const invoke = async (method: string, extra: Record<string, unknown> = {}) => {
  const req = createRequest<NextApiRequest>({
    method: method as 'GET',
    ...extra,
  });
  const res = createResponse<NextApiResponse>();
  await handler(req, res);
  return res;
};

describe('/api/sections', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('writes are disabled (no permission governs page content yet)', () => {
    it.each([
      [
        'POST',
        {
          body: [{ id: 1, name: 'Hero', stagedDelete: true }, { name: 'New' }],
        },
      ],
      ['DELETE', { body: { id: 1 } }],
      ['PUT', { body: {} }],
      ['PATCH', { body: {} }],
    ])(
      'refuses %s without touching either Supabase client',
      async (method, extra) => {
        const res = await invoke(method, extra);

        expect(res.statusCode).toBe(405);
        expect(res.getHeader('Allow')).toEqual(['GET']);
        expect(mockAdminFrom).not.toHaveBeenCalled();
        expect(mockPublicFrom).not.toHaveBeenCalled();
      },
    );
  });

  describe('public read', () => {
    const mockPageQuery = (result: { data: unknown; error: unknown }) => {
      const select = jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          order: jest.fn().mockResolvedValue(result),
        }),
      });
      mockAdminFrom.mockReturnValue({ select });
      return select;
    };

    it("returns the page's sections with an explicit column list", async () => {
      const page = { id: 1, slug: 'about', sections: [] };
      const select = mockPageQuery({ data: [page], error: null });

      const res = await invoke('GET', { query: { slug: 'about' } });

      expect(res.statusCode).toBe(200);
      expect(res._getJSONData()).toEqual(page);
      expect(mockAdminFrom).toHaveBeenCalledWith('pages');
      expect(select).toHaveBeenCalledWith(
        'id, slug, sections(id, page_id, name, order, data)',
      );
    });

    it('does not pass database error details to the caller', async () => {
      mockPageQuery({
        data: null,
        error: { message: 'relation "internal_thing" does not exist' },
      });

      const res = await invoke('GET', { query: { slug: 'about' } });

      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res._getJSONData())).not.toContain(
        'internal_thing',
      );
    });
  });
});
