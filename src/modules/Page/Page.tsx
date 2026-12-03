import styled from 'styled-components';
import { Nav, Footer } from 'modules';
import { useEffect, useState } from 'react';
import { Colors } from 'theme';
import { Announcement, BackToTop } from 'components';
import { getPublicAnnouncementBanner } from 'api/announcementBanner';
import type { PublicAnnouncementBannerType } from 'types/AnnouncementBanner';

// setTimeout overflows above 2^31-1 ms (~24.8 days) and fires immediately. A boundary further out
// than that just costs one extra fetch, which then sets the next timer.
const MAX_TIMER_DELAY_MS = 2_147_483_647;
// Lands the refetch safely past the boundary rather than on it.
const BOUNDARY_SETTLE_MS = 1_000;

const PageContainer = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  margin: 0 auto;
  overflow-x: hidden;
  overflow-x: clip;
  background-color: ${Colors.white};

  abbr {
    text-decoration: none;
  }
`;

interface PageProps {
  children: React.ReactNode;
}

export const Page = ({ children }: PageProps) => {
  const [banner, setBanner] = useState<PublicAnnouncementBannerType | null>(
    null,
  );

  useEffect(() => {
    let mounted = true;
    let boundaryTimer: ReturnType<typeof setTimeout> | undefined;

    // A visitor who leaves a tab open across a scheduled start or end still sees the change. The
    // database supplies the delay, never a timestamp, so the browser's clock is never consulted.
    const load = async () => {
      try {
        const { banner: liveBanner, nextChangeInMs } =
          await getPublicAnnouncementBanner();
        if (!mounted) return;
        setBanner(liveBanner);
        if (nextChangeInMs != null) {
          boundaryTimer = setTimeout(
            load,
            Math.min(nextChangeInMs + BOUNDARY_SETTLE_MS, MAX_TIMER_DELAY_MS),
          );
        }
      } catch {
        // no banner is fine; fail silently
      }
    };
    load();

    return () => {
      mounted = false;
      clearTimeout(boundaryTimer);
    };
  }, []);

  return (
    <PageContainer>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Announcement
        text={banner?.text}
        isVisible={!!banner}
        linkText={banner?.link_text ?? undefined}
        href={banner?.href ?? undefined}
      />
      <Nav />
      <main id="main-content" tabIndex={-1} role="main">
        {children}
      </main>
      <Footer />
      <BackToTop />
    </PageContainer>
  );
};
