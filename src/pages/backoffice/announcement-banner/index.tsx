import Head from 'next/head';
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
import { supabaseAdmin } from 'lib/supabaseAdmin';
import { getServerSession } from 'next-auth';
import { getCurrentBackofficeUserByEmail } from 'lib/backoffice/currentUser';
import { hasPolicy } from 'lib/backoffice/permissions';
import { authOptions } from 'pages/api/auth/[...nextauth]';
import { useToast } from 'context/ToastContext';
import BackofficeShell from 'modules/Backoffice/BackofficeShell';
import { Spaces } from 'theme';

export default function AnnouncementBannerAdmin({
  initialBanner,
  error,
}: {
  initialBanner: AnnouncementBannerType | null;
  error?: string;
}) {
  const [banner, setBanner] = useState<AnnouncementBannerType | null>(
    initialBanner,
  );
  const [draft, setDraft] = useState<Partial<AnnouncementBannerType>>(
    initialBanner ?? {},
  );
  const { showToast } = useToast();

  const handleUpdate = useCallback(
    async (id: string, updates: Partial<AnnouncementBannerType>) => {
      try {
        const res = await fetch('/api/announcementBanner/update', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, updates }),
        });

        const payload = await res.json();

        if (!res.ok) {
          throw new Error(
            payload?.error ?? 'Failed to update announcement banner',
          );
        }

        setBanner(payload as AnnouncementBannerType);
        showToast(
          'Announcement banner updated successfully. Please refresh the page to see the changes.',
          'success',
        );
      } catch (err) {
        console.error('Announcement banner update failed', err);
        showToast('Failed to update announcement banner', 'error');
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (banner) {
      setDraft({
        text: banner.text,
        link_text: banner.link_text,
        href: banner.href,
        is_visible: banner.is_visible,
      });
    }
  }, [banner]);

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
            {banner ? (
              <FluidContainer flex flexDirection="column" padding="0">
                <Typography variant="span">Preview:</Typography>
                {/* Preview */}
                <Announcement
                  linkText={draft.link_text}
                  href={draft.href}
                  text={draft.text ?? ''}
                  isVisible={!!draft.is_visible}
                  isPreview={true}
                />

                {/* Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!banner) return;
                    handleUpdate(banner.id, draft);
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
                        value={draft.text ?? ''}
                        onChange={(e: { target: { value: any } }) =>
                          setDraft((p) => ({ ...p, text: e.target.value }))
                        }
                      />
                    </Label>

                    <Label>
                      <Typography variant="span">Link Text</Typography>
                      <Input
                        type="text"
                        value={draft.link_text ?? ''}
                        onChange={(e: { target: { value: any } }) =>
                          setDraft((p) => ({
                            ...p,
                            link_text: e.target.value,
                          }))
                        }
                      />
                    </Label>

                    <Label>
                      <Typography variant="span">Link URL</Typography>
                      <Input
                        type="url"
                        value={draft.href ?? ''}
                        onChange={(e: { target: { value: any } }) =>
                          setDraft((p) => ({ ...p, href: e.target.value }))
                        }
                      />
                    </Label>
                    <FluidContainer
                      flex
                      flexDirection="column"
                      padding="0"
                      alignItems="flex-start"
                    >
                      <Label>
                        <Typography variant="span">Visible</Typography>
                        <Input
                          type="checkbox"
                          checked={!!draft.is_visible}
                          onChange={(e: { target: { checked: any } }) =>
                            setDraft((p) => ({
                              ...p,
                              is_visible: e.target.checked,
                            }))
                          }
                        />
                      </Label>
                    </FluidContainer>
                    <FluidContainer padding="0">
                      <Button type="submit" variant="primary">
                        Save Banner
                      </Button>
                    </FluidContainer>
                  </FluidContainer>
                </form>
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

export async function getServerSideProps(ctx: any) {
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

  // Server client: the public one only sees a banner while it is live, so a hidden banner would
  // vanish from its own editor. Only reachable after the edit-policy check above.
  const { data: initialBanner, error: bannerError } = await supabaseAdmin
    .from('announcement_banners')
    .select('id, text, is_visible, link_text, href')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (bannerError) throw new Error(bannerError.message);
  return { props: { initialBanner } };
}
