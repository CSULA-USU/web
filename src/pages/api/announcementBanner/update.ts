import type { NextApiRequest, NextApiResponse } from 'next';
import { supabaseAdmin } from 'lib/supabaseAdmin';
import { requireBackofficePolicyV2 } from 'lib/backoffice';
import { ANNOUNCEMENT_BANNER_ADMIN_COLUMNS } from 'lib/announcementBanner/admin';

type BannerUpdates = Partial<{
  text: string;
  is_visible: boolean;
  link_text: string | null;
  href: string | null;
  starts_at: string | null;
  ends_at: string | null;
  schedule_paused: boolean;
}>;

// Postgres check_violation: one of the table's own rules rejected the row. Keyed by constraint
// name, because the table has rules beyond the schedule ones (link text needs a URL) and a wrong
// explanation is worse than a generic one.
const CHECK_VIOLATION = '23514';
const CONSTRAINT_MESSAGES: Record<string, string> = {
  announcement_banners_schedule_order: 'End must be after start',
  announcement_banners_pause_needs_schedule:
    'Only a scheduled banner can be paused',
  announcement_banners_link_requires_href: 'Link text needs a link URL',
};

/** undefined = leave alone, null = clear, string = must be a real instant (stored as UTC ISO). */
const parseInstant = (value: unknown): string | null | undefined | false => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return false;
  const instant = Date.parse(value);
  return Number.isNaN(instant) ? false : new Date(instant).toISOString();
};

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = await requireBackofficePolicyV2(req, res, {
    pageKey: 'announcementBanner',
    action: 'edit',
    scope: '*',
  });

  if (!auth.ok) return;

  const { id, updates } = req.body as { id?: string; updates?: BannerUpdates };
  if (!id || !updates)
    return res.status(400).json({ error: 'Missing id or updates' });

  const startsAt = parseInstant(updates.starts_at);
  const endsAt = parseInstant(updates.ends_at);
  if (startsAt === false || endsAt === false) {
    return res.status(400).json({ error: 'Invalid start or end time' });
  }
  if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) {
    return res.status(400).json({ error: 'End must be after start' });
  }
  if (
    updates.schedule_paused !== undefined &&
    typeof updates.schedule_paused !== 'boolean'
  ) {
    return res.status(400).json({ error: 'Invalid schedule_paused' });
  }

  // Clearing both dates returns the banner to manual mode, where a pause means nothing (and the
  // table refuses one). Unpause here so a client that forgets doesn't get a constraint error.
  const clearsSchedule = startsAt === null && endsAt === null;
  const schedulePaused = clearsSchedule ? false : updates.schedule_paused;

  const safeUpdates: BannerUpdates = {
    ...(updates.text !== undefined ? { text: updates.text } : {}),
    ...(updates.is_visible !== undefined
      ? { is_visible: updates.is_visible }
      : {}),
    ...(updates.link_text !== undefined
      ? { link_text: updates.link_text }
      : {}),
    ...(updates.href !== undefined ? { href: updates.href } : {}),
    ...(startsAt !== undefined ? { starts_at: startsAt } : {}),
    ...(endsAt !== undefined ? { ends_at: endsAt } : {}),
    ...(schedulePaused !== undefined
      ? { schedule_paused: schedulePaused }
      : {}),
  };

  const { data, error: updateError } = await supabaseAdmin
    .from('announcement_banners')
    .update(safeUpdates)
    .eq('id', id)
    .select(ANNOUNCEMENT_BANNER_ADMIN_COLUMNS)
    .single();

  if (updateError) {
    if (updateError.code === CHECK_VIOLATION) {
      const constraint = Object.keys(CONSTRAINT_MESSAGES).find((name) =>
        updateError.message.includes(name),
      );
      return res.status(400).json({
        error: constraint
          ? CONSTRAINT_MESSAGES[constraint]
          : 'The banner could not be saved as entered',
      });
    }
    return res.status(500).json({ error: updateError.message });
  }
  return res.status(200).json(data);
}

export default handler;
