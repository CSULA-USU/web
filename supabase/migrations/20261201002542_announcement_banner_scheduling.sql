-- Announcement banner scheduling.
--
-- The rest of this project's schema was built in the dashboard; this is the first migration
-- Supabase has recorded (version 20261201002542, applied through the MCP server). Safe to re-run.
--
-- Visibility rule (mirrored in src/utils/announcementBannerSchedule.ts, which drives the admin
-- status labels; change both together):
--   * No schedule, or schedule paused  → `is_visible` decides (the manual switch).
--   * Otherwise                        → live when starts_at <= now < ends_at, either bound optional.
-- "Show now" / "Hide now" set `is_visible` and pause the schedule, so a scheduled boundary can never
-- undo a manual override, and the saved dates survive until someone resumes the schedule.

begin;

alter table public.announcement_banners
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists schedule_paused boolean not null default false;

alter table public.announcement_banners
  drop constraint if exists announcement_banners_schedule_order,
  add constraint announcement_banners_schedule_order
    check (starts_at is null or ends_at is null or starts_at < ends_at),
  -- A pause with nothing to pause would leave a "Schedule paused" status on a manual banner.
  drop constraint if exists announcement_banners_pause_needs_schedule,
  add constraint announcement_banners_pause_needs_schedule
    check (not schedule_paused or starts_at is not null or ends_at is not null);

comment on column public.announcement_banners.is_visible is
  'Manual visibility. Decides only when there is no schedule or schedule_paused is true.';
comment on column public.announcement_banners.starts_at is
  'Inclusive. Null with ends_at set means live immediately.';
comment on column public.announcement_banners.ends_at is
  'Exclusive. Null with starts_at set means live until manually hidden.';
comment on column public.announcement_banners.schedule_paused is
  'Set by Show now / Hide now. Keeps the saved dates but hands visibility back to is_visible.';

create or replace function public.announcement_banner_is_live(
  p_is_visible boolean,
  p_schedule_paused boolean,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_at timestamptz
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_schedule_paused or (p_starts_at is null and p_ends_at is null) then p_is_visible
    else (p_starts_at is null or p_starts_at <= p_at) and (p_ends_at is null or p_at < p_ends_at)
  end
$$;

-- Same rows as the old `is_visible = true` policy for every unscheduled banner, but a banner that is
-- scheduled for later (or expired) is no longer readable through the public REST endpoint.
drop policy if exists "Public can read visible announcement banners" on public.announcement_banners;
drop policy if exists "Public can read live announcement banners" on public.announcement_banners;
create policy "Public can read live announcement banners"
  on public.announcement_banners
  for select
  to anon
  using (public.announcement_banner_is_live(is_visible, schedule_paused, starts_at, ends_at, now()));

-- The public site's only read. Security definer because the next boundary can belong to a banner
-- that is not live yet; it returns that banner's time, never its content. The delay is relative so
-- the browser's clock, which may be wrong, never decides when a boundary has passed.
create or replace function public.get_public_announcement_banner()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with live as (
    select b.id, b.text, b.link_text, b.href
    from public.announcement_banners b
    where public.announcement_banner_is_live(b.is_visible, b.schedule_paused, b.starts_at, b.ends_at, now())
    order by b.updated_at desc
    limit 1
  ),
  boundaries as (
    select b.starts_at as boundary_at from public.announcement_banners b
      where not b.schedule_paused and b.starts_at > now()
    union all
    select b.ends_at from public.announcement_banners b
      where not b.schedule_paused and b.ends_at > now()
  )
  select jsonb_build_object(
    'banner', (select to_jsonb(live) from live),
    'next_change_in_ms',
      (select ceil(extract(epoch from (min(boundary_at) - now())) * 1000)::bigint from boundaries)
  )
$$;

revoke all on function public.get_public_announcement_banner() from public;
grant execute on function public.get_public_announcement_banner() to anon, authenticated;

commit;
