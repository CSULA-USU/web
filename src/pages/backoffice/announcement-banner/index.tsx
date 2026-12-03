import Head from 'next/head';
import type { GetServerSidePropsContext } from 'next';
import { Page } from 'modules';
import {
  FluidContainer,
  Typography,
  Button,
  Input,
  Label,
  Announcement,
} from 'components';
import { useState, useCallback, useEffect } from 'react';
import type { AnnouncementBannerType } from 'types/AnnouncementBanner';
import { getLatestAnnouncementBannerForAdmin } from 'lib/announcementBanner/admin';
import { getServerSession } from 'next-auth';
import { getCurrentBackofficeUserByEmail } from 'lib/backoffice/currentUser';
import { hasPolicy } from 'lib/backoffice/permissions';
import { authOptions } from 'pages/api/auth/[...nextauth]';
import { useToast } from 'context/ToastContext';
import BackofficeShell from 'modules/Backoffice/BackofficeShell';
import styled from 'styled-components';
import { Colors, Radii, Spaces } from 'theme';
import {
  describeBannerState,
  hasSchedule,
  isBannerStateLive,
  nextBannerBoundary,
  resolveBannerState,
} from 'utils/announcementBannerSchedule';
import {
  EMPTY_WALL_TIME_FIELDS,
  formatPacific,
  fromPacificWallTime,
  fromWallTimeFields,
  toPacificWallTime,
  toWallTimeFields,
  type WallTimeFields,
} from 'utils/pacificTime';

type BannerUpdates = Partial<
  Pick<
    AnnouncementBannerType,
    | 'text'
    | 'link_text'
    | 'href'
    | 'is_visible'
    | 'starts_at'
    | 'ends_at'
    | 'schedule_paused'
  >
>;

/** The editable fields, with schedule bounds as Pacific wall times split for typing. */
interface BannerDraft {
  text: string;
  linkText: string;
  href: string;
  startsAt: WallTimeFields;
  endsAt: WallTimeFields;
}

const toScheduleFields = (iso: string | null | undefined): WallTimeFields =>
  iso ? toWallTimeFields(toPacificWallTime(iso)) : EMPTY_WALL_TIME_FIELDS;

const toDraft = (banner: AnnouncementBannerType): BannerDraft => ({
  text: banner.text ?? '',
  linkText: banner.link_text ?? '',
  href: banner.href ?? '',
  startsAt: toScheduleFields(banner.starts_at),
  endsAt: toScheduleFields(banner.ends_at),
});

const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, 2);

// Input sets no border, so each browser drew its own default, which no button or select could
// match exactly. One explicit border for every control on the form, Clear included.
const CONTROL_BORDER = `1px solid ${Colors.grey}`;

const BannerForm = styled.form`
  input,
  select {
    border: ${CONTROL_BORDER};
    border-radius: ${Radii.control};
  }
`;

// Every control in a schedule row shares the text inputs' 35px height, radius and type size, so the
// row reads as one line. Button's own 18px 36px padding made Clear twice the height of the fields.
// `&&` because these restyle shared components whose own rules would otherwise tie and win.
const ScheduleFieldset = styled.fieldset`
  border: none;
  margin: 0;
  padding: 0;
  min-width: 0;
`;

const ScheduleLegend = styled.legend`
  padding: 0;
  margin-bottom: 4px;
  font-size: 14px;
`;

// Wraps between the date and the time on narrow screens, never inside the time.
const ScheduleRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${Spaces.sm};
`;

const TimeGroup = styled.div`
  display: flex;
  align-items: center;
  gap: ${Spaces.xs};
`;

const DateInput = styled(Input)`
  && {
    width: 160px;
  }
`;

// Room for two digits or the "mm" placeholder; text rather than number, so no stepper arrows and
// no scroll-to-change.
const TimePartInput = styled(Input)`
  && {
    width: 56px;
    padding: 0 6px;
    text-align: center;
  }
`;

const PeriodSelect = styled.select`
  height: 35px;
  padding: 0 8px;
  font-size: 14px;
  background-color: ${Colors.white};
  &:focus {
    box-shadow: 0 0 0 2px ${Colors.black};
  }
`;

const ClearButton = styled(Button)`
  && {
    height: 35px;
    padding: 0 14px;
    border: ${CONTROL_BORDER};
    border-radius: ${Radii.control};
    font-size: 14px;
    font-weight: 600;
  }
`;

const MAX_TIMER_DELAY_MS = 2_147_483_647;

export default function AnnouncementBannerAdmin({
  initialBanner,
  renderedAt,
  error,
}: {
  initialBanner: AnnouncementBannerType | null;
  renderedAt?: string;
  error?: string;
}) {
  const [banner, setBanner] = useState<AnnouncementBannerType | null>(
    initialBanner,
  );
  const [draft, setDraft] = useState<BannerDraft | null>(
    initialBanner ? toDraft(initialBanner) : null,
  );
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const { showToast } = useToast();

  // The server's clock on first render, so the status line hydrates identically; the browser's
  // clock from then on. Re-rendered at the next scheduled boundary so "Scheduled for" turns into
  // "Live until" (and that into "Expired") without a reload. A boundary that already passed gives
  // the timer a negative delay, so a stale `now` corrects itself on the next tick.
  const [now, setNow] = useState(() =>
    renderedAt ? new Date(renderedAt) : new Date(0),
  );
  useEffect(() => {
    const boundary = banner ? nextBannerBoundary(banner, now) : null;
    if (!boundary) return;
    const timer = setTimeout(
      () => setNow(new Date()),
      Math.min(boundary.getTime() - Date.now() + 250, MAX_TIMER_DELAY_MS),
    );
    return () => clearTimeout(timer);
  }, [banner, now]);

  const sendUpdate = useCallback(
    async (updates: BannerUpdates, successMessage: string) => {
      if (!banner) return false;
      setIsSaving(true);
      try {
        const res = await fetch('/api/announcementBanner/update', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: banner.id, updates }),
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(
            payload?.error ?? 'Failed to update announcement banner',
          );
        }
        setBanner(payload as AnnouncementBannerType);
        setNow(new Date());
        showToast(successMessage, 'success');
        return true;
      } catch (err) {
        console.error('Announcement banner update failed', err);
        showToast(
          err instanceof Error ? err.message : 'Update failed',
          'error',
        );
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [banner, showToast],
  );

  const handleSave = async () => {
    if (!draft) return;
    const startsAtWallTime = fromWallTimeFields(draft.startsAt);
    const endsAtWallTime = fromWallTimeFields(draft.endsAt);
    if (startsAtWallTime === null || endsAtWallTime === null) {
      setScheduleError(
        `Enter a full ${
          startsAtWallTime === null ? 'start' : 'end'
        } date and time: hour 1–12, minute 0–59.`,
      );
      return;
    }

    const startsAt = startsAtWallTime
      ? fromPacificWallTime(startsAtWallTime)
      : null;
    const endsAt = endsAtWallTime ? fromPacificWallTime(endsAtWallTime) : null;

    if ((startsAtWallTime && !startsAt) || (endsAtWallTime && !endsAt)) {
      setScheduleError(
        'That time is skipped when daylight saving starts. Pick another.',
      );
      return;
    }
    if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) {
      setScheduleError('End must be after start.');
      return;
    }
    setScheduleError(null);

    const saved = await sendUpdate(
      {
        text: draft.text,
        link_text: draft.linkText || null,
        href: draft.href || null,
        starts_at: startsAt,
        ends_at: endsAt,
      },
      'Banner saved',
    );
    // Only a save resets the form. Show / Hide / Resume leave unsaved edits alone.
    if (saved) {
      setDraft({
        ...draft,
        startsAt: toScheduleFields(startsAt),
        endsAt: toScheduleFields(endsAt),
      });
    }
  };

  if (error) {
    return (
      <Page>
        <Head>
          <title>Announcement Banner &ndash; Error</title>
        </Head>
        <BackofficeShell
          title="Announcement Banner Admin Error"
          subtitle="Manage banner that error goes on top of the website"
        >
          <FluidContainer padding="24px">
            <Typography variant="title" size="xl">
              Error Loading Announcement Banners
            </Typography>
            <Typography variant="span" size="md" margin="16px 0">
              {error}
            </Typography>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Retry
            </Button>
          </FluidContainer>
        </BackofficeShell>
      </Page>
    );
  }

  const state = banner ? resolveBannerState(banner, now) : null;
  const isLive = state ? isBannerStateLive(state) : false;
  const scheduled = banner ? hasSchedule(banner) : false;
  const isManuallyShown =
    state?.kind === 'manualShown' || state?.kind === 'overrideShown';
  const isManuallyHidden =
    state?.kind === 'manualHidden' || state?.kind === 'overrideHidden';

  return (
    <Page>
      <Head>
        <title>Announcement Banner</title>
      </Head>
      <BackofficeShell
        title="Announcement Banner"
        subtitle="Manage banner that goes on top of the website"
      >
        <FluidContainer
          padding="0"
          width="100%"
          innerPadding="0"
          innerMaxWidth="100%"
          flex
          flexDirection="column"
        >
          <FluidContainer>
            {banner && draft && state ? (
              <FluidContainer flex flexDirection="column" padding="0">
                <Typography variant="span">Preview:</Typography>
                {/* Shown whatever the public state, so a hidden, scheduled or expired banner can still be checked. */}
                <Announcement
                  linkText={draft.linkText}
                  href={draft.href}
                  text={draft.text}
                  isVisible
                  isPreview
                />

                <FluidContainer
                  padding="0"
                  flex
                  flexDirection="column"
                  gap={Spaces.xs}
                  margin={`${Spaces.md} 0 0 0`}
                >
                  {/* Effective state first; it is what visitors see right now. */}
                  <Typography as="p" variant="span" weight="700">
                    {isLive ? 'Live' : 'Not live'} ·{' '}
                    {describeBannerState(state)}
                  </Typography>
                  <Typography as="p" variant="span" color="greyMid">
                    Saved schedule:{' '}
                    {scheduled
                      ? `${
                          banner.starts_at
                            ? `starts ${formatPacific(banner.starts_at)}`
                            : 'starts now'
                        } · ${
                          banner.ends_at
                            ? `ends ${formatPacific(banner.ends_at)}`
                            : 'no end'
                        }`
                      : 'none (manual)'}
                  </Typography>
                  <FluidContainer
                    padding="0"
                    flex
                    flexWrap="wrap"
                    gap={Spaces.sm}
                    margin={`${Spaces.xs} 0 0 0`}
                  >
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isSaving || isManuallyShown}
                      onClick={() =>
                        sendUpdate(
                          { is_visible: true, schedule_paused: scheduled },
                          'Banner shown',
                        )
                      }
                    >
                      Show now
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving || isManuallyHidden}
                      onClick={() =>
                        sendUpdate(
                          { is_visible: false, schedule_paused: scheduled },
                          'Banner hidden',
                        )
                      }
                    >
                      Hide now
                    </Button>
                    {scheduled && banner.schedule_paused && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSaving}
                        onClick={() =>
                          sendUpdate(
                            { schedule_paused: false },
                            'Schedule resumed',
                          )
                        }
                      >
                        Resume schedule
                      </Button>
                    )}
                  </FluidContainer>
                  {scheduled && (
                    <Typography as="p" variant="span" color="greyMid">
                      Show now and Hide now pause the schedule until you resume
                      it. Show now keeps the banner up past its scheduled end.
                    </Typography>
                  )}
                </FluidContainer>

                <BannerForm
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSave();
                  }}
                >
                  <FluidContainer
                    padding="0"
                    flex
                    flexDirection="column"
                    gap="16px"
                    margin={`${Spaces.md} 0 0 0`}
                  >
                    <Label>
                      <Typography variant="span">Banner Text</Typography>
                      <Input
                        type="text"
                        value={draft.text}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setDraft({ ...draft, text: e.target.value })
                        }
                      />
                    </Label>

                    <Label>
                      <Typography variant="span">Link Text</Typography>
                      <Input
                        type="text"
                        value={draft.linkText}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setDraft({ ...draft, linkText: e.target.value })
                        }
                      />
                    </Label>

                    <Label>
                      <Typography variant="span">Link URL</Typography>
                      <Input
                        type="url"
                        value={draft.href}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setDraft({ ...draft, href: e.target.value })
                        }
                      />
                    </Label>

                    {(
                      [
                        ['startsAt', 'Start'],
                        ['endsAt', 'End'],
                      ] as const
                    ).map(([field, label]) => {
                      const fields = draft[field];
                      const update = (changes: Partial<WallTimeFields>) =>
                        setDraft({
                          ...draft,
                          [field]: { ...fields, ...changes },
                        });
                      const isEmpty =
                        !fields.date && !fields.hour && !fields.minute;
                      return (
                        <ScheduleFieldset key={field}>
                          <ScheduleLegend>
                            {label} (Pacific Time)
                          </ScheduleLegend>
                          <ScheduleRow>
                            <DateInput
                              type="date"
                              aria-label={`${label} date`}
                              value={fields.date}
                              onChange={(
                                e: React.ChangeEvent<HTMLInputElement>,
                              ) => update({ date: e.target.value })}
                            />
                            <TimeGroup>
                              <TimePartInput
                                type="text"
                                inputMode="numeric"
                                placeholder="hh"
                                aria-label={`${label} hour`}
                                value={fields.hour}
                                onChange={(
                                  e: React.ChangeEvent<HTMLInputElement>,
                                ) =>
                                  update({ hour: digitsOnly(e.target.value) })
                                }
                              />
                              <span aria-hidden="true">:</span>
                              <TimePartInput
                                type="text"
                                inputMode="numeric"
                                placeholder="mm"
                                aria-label={`${label} minute`}
                                value={fields.minute}
                                onChange={(
                                  e: React.ChangeEvent<HTMLInputElement>,
                                ) =>
                                  update({ minute: digitsOnly(e.target.value) })
                                }
                                onBlur={() => {
                                  if (fields.minute.length === 1) {
                                    update({
                                      minute: fields.minute.padStart(2, '0'),
                                    });
                                  }
                                }}
                              />
                              <PeriodSelect
                                aria-label={`${label} AM or PM`}
                                value={fields.period}
                                onChange={(
                                  e: React.ChangeEvent<HTMLSelectElement>,
                                ) =>
                                  update({
                                    period: e.target
                                      .value as WallTimeFields['period'],
                                  })
                                }
                              >
                                <option value="AM">AM</option>
                                <option value="PM">PM</option>
                              </PeriodSelect>
                            </TimeGroup>
                            <ClearButton
                              type="button"
                              variant="outline"
                              aria-label={`Clear ${label.toLowerCase()} time`}
                              disabled={isEmpty}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  [field]: EMPTY_WALL_TIME_FIELDS,
                                })
                              }
                            >
                              Clear
                            </ClearButton>
                          </ScheduleRow>
                        </ScheduleFieldset>
                      );
                    })}

                    <Typography as="p" variant="span" color="greyMid">
                      Leave both empty to show and hide by hand.
                    </Typography>

                    {scheduleError && (
                      <Typography as="p" variant="span" color="redDark">
                        <span role="alert">{scheduleError}</span>
                      </Typography>
                    )}

                    <FluidContainer padding="0">
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={isSaving}
                      >
                        Save Banner
                      </Button>
                    </FluidContainer>
                  </FluidContainer>
                </BannerForm>
              </FluidContainer>
            ) : (
              <Typography>No announcement banner found.</Typography>
            )}
          </FluidContainer>
        </FluidContainer>
      </BackofficeShell>
    </Page>
  );
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
  const session = await getServerSession(ctx.req, ctx.res, authOptions);

  if (!session) {
    return {
      redirect: {
        destination: `/backoffice/signin?callbackUrl=${encodeURIComponent(
          ctx.resolvedUrl,
        )}`,
        permanent: false,
      },
    };
  }

  const { user, error } = await getCurrentBackofficeUserByEmail(
    session.user?.email,
  );

  if (error || !user) {
    return { props: { initialBanner: null, error: 'Unauthorized' } };
  }

  if (
    !hasPolicy(user, {
      pageKey: 'announcementBanner',
      action: 'edit',
      scope: '*',
    })
  ) {
    return {
      redirect: {
        destination: '/backoffice',
        permanent: false,
      },
    };
  }

  const initialBanner = await getLatestAnnouncementBannerForAdmin();
  return {
    props: { initialBanner, renderedAt: new Date().toISOString() },
  };
}
