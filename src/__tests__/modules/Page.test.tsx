/**
 * @jest-environment jsdom
 */
jest.mock('api/announcementBanner', () => ({
  getPublicAnnouncementBanner: jest.fn(),
}));

// Page's chrome is irrelevant here, and Nav pulls in session and router state.
jest.mock('modules', () => ({
  Nav: () => null,
  Footer: () => null,
}));

jest.mock('components', () => ({
  BackToTop: () => null,
  Announcement: ({ text, isVisible }: { text?: string; isVisible: boolean }) =>
    isVisible ? <div role="status">{text}</div> : null,
}));

import { act, render, screen } from '@testing-library/react';
import { Page } from 'modules/Page/Page';
import { getPublicAnnouncementBanner } from 'api/announcementBanner';

const mockGetBanner = getPublicAnnouncementBanner as jest.Mock;

const liveBanner = {
  id: '1',
  text: 'Closed Friday',
  link_text: null,
  href: null,
};

describe('Page announcement banner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGetBanner.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('refetches when the database says a boundary is due, and hides an expired banner', async () => {
    mockGetBanner
      .mockResolvedValueOnce({ banner: liveBanner, nextChangeInMs: 60_000 })
      .mockResolvedValueOnce({ banner: null, nextChangeInMs: null });

    render(<Page>content</Page>);
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      'Closed Friday',
    );

    // Not before the boundary (plus its settle margin)...
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetBanner).toHaveBeenCalledTimes(1);

    // ...and promptly after it.
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(mockGetBanner).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status')).toBeNull();

    // No further boundary, no further polling.
    await act(async () => {
      jest.advanceTimersByTime(24 * 3_600_000);
    });
    expect(mockGetBanner).toHaveBeenCalledTimes(2);
  });

  it('shows a scheduled banner when its start arrives', async () => {
    mockGetBanner
      .mockResolvedValueOnce({ banner: null, nextChangeInMs: 5_000 })
      .mockResolvedValueOnce({ banner: liveBanner, nextChangeInMs: null });

    render(<Page>content</Page>);
    await act(async () => {});
    expect(screen.queryByRole('status')).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      'Closed Friday',
    );
  });

  it('caps a far-off boundary at the largest delay setTimeout honors', async () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    mockGetBanner.mockResolvedValue({
      banner: liveBanner,
      nextChangeInMs: 90 * 24 * 3_600_000,
    });

    render(<Page>content</Page>);
    await screen.findByRole('status');

    expect(setTimeoutSpy).toHaveBeenCalledWith(
      expect.any(Function),
      2_147_483_647,
    );
    setTimeoutSpy.mockRestore();
  });

  it('stops its timer on unmount', async () => {
    mockGetBanner.mockResolvedValue({
      banner: liveBanner,
      nextChangeInMs: 1_000,
    });

    const { unmount } = render(<Page>content</Page>);
    await screen.findByRole('status');
    unmount();

    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(mockGetBanner).toHaveBeenCalledTimes(1);
  });
});
