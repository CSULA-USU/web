/** @jest-environment jsdom */
jest.mock('modules', () => ({
  Page: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('components', () => {
  const React = jest.requireActual('react');
  return {
    Button: React.forwardRef(function MockButton(
      { variant: _variant, ...props }: any,
      ref: any,
    ) {
      return <button ref={ref} {...props} />;
    }),
    PageMeta: () => null,
    Typography: ({ as: Element = 'p', children, id }: any) => (
      <Element id={id}>{children}</Element>
    ),
  };
});

import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import Music from 'pages/graffix/web-team/music';
import songs from 'data/songs.json';

const click = async (button: HTMLElement) => {
  await act(async () => {
    fireEvent.click(button);
  });
};
const renderMusic = async () => {
  await act(async () => {
    render(<Music />);
  });
};
const currentTitle = () =>
  document.querySelector('#now-playing-title')?.textContent;
const audioPlayCount = () =>
  (HTMLMediaElement.prototype.play as jest.Mock).mock.contexts.filter(
    (element) => element instanceof HTMLAudioElement,
  ).length;
const endSong = async () => {
  await act(async () => {
    fireEvent.ended(document.querySelector('audio')!);
  });
};

beforeEach(() => {
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  jest
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      Object.defineProperty(this, 'paused', {
        configurable: true,
        value: false,
      });
      this.dispatchEvent(new Event('play'));
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    });
  jest
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(function (this: HTMLMediaElement) {
      Object.defineProperty(this, 'paused', {
        configurable: true,
        value: true,
      });
      this.dispatchEvent(new Event('pause'));
    });
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

it('resumes buffered audio without flashing a loading message or reloading media', async () => {
  await renderMusic();
  await click(screen.getByRole('button', { name: 'Play' }));
  await click(screen.getByRole('button', { name: 'Pause' }));
  const audio = document.querySelector('audio')!;
  audio.currentTime = 42;
  Object.defineProperty(audio, 'readyState', {
    configurable: true,
    value: HTMLMediaElement.HAVE_ENOUGH_DATA,
  });
  const loads = jest.mocked(HTMLMediaElement.prototype.load).mock.calls.length;
  const video = document.querySelector('video[data-artwork-video="selected"]');
  let finishPlay!: () => void;
  jest
    .mocked(HTMLMediaElement.prototype.play)
    .mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'));
      return new Promise<void>((resolve) => {
        finishPlay = resolve;
      });
    });
  await click(screen.getByRole('button', { name: 'Play' }));
  expect(screen.getByRole('status').textContent).toBe('');
  expect(audio.currentTime).toBe(42);
  expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(loads);
  expect(document.querySelector('video[data-artwork-video="selected"]')).toBe(
    video,
  );
  await act(async () => {
    finishPlay();
  });
  act(() => {
    fireEvent.waiting(audio);
  });
  expect(screen.getByRole('status').textContent).toBe('Loading song…');
  act(() => {
    fireEvent.playing(audio);
  });
  expect(screen.getByRole('status').textContent).toBe('');
});

it.each([
  { code: 4, position: 0 },
  { code: 2, position: 42 },
])(
  'retries audio error $code and restores playback at $position seconds',
  async ({ code, position }) => {
    await renderMusic();
    await click(screen.getByRole('button', { name: 'Play' }));
    const audio = document.querySelector('audio')!;
    const source = audio.getAttribute('src');
    audio.currentTime = position;
    Object.defineProperty(audio, 'error', {
      configurable: true,
      value: { code, message: 'Download failed' },
    });
    act(() => {
      audio.pause();
      fireEvent.error(audio);
    });
    const loads = jest
      .mocked(HTMLMediaElement.prototype.load)
      .mock.contexts.filter((element) => element === audio).length;
    jest
      .mocked(HTMLMediaElement.prototype.load)
      .mockImplementation(function (this: HTMLMediaElement) {
        if (this !== audio) return;
        Object.defineProperty(audio, 'error', {
          configurable: true,
          value: null,
        });
        Object.defineProperty(audio, 'readyState', {
          configurable: true,
          value: 0,
        });
        audio.currentTime = 0;
      });
    await click(screen.getByRole('button', { name: 'Play' }));
    expect(
      jest
        .mocked(HTMLMediaElement.prototype.load)
        .mock.contexts.filter((element) => element === audio),
    ).toHaveLength(loads + 1);
    expect(audio.getAttribute('src')).toBe(source);
    expect(audio.error).toBeNull();
    Object.defineProperty(audio, 'duration', {
      configurable: true,
      value: 200,
    });
    act(() => {
      fireEvent.loadedMetadata(audio);
    });
    expect(audio.currentTime).toBe(position);
    expect(screen.getByRole('status').textContent).toBe('');
  },
);

it('switches to the selected song lyrics without interrupting playback', async () => {
  await renderMusic();
  await click(screen.getByRole('button', { name: 'Play ArT aTtaCk' }));
  const lyricsTab = screen.getByRole('tab', { name: 'Lyrics' });
  await click(lyricsTab);
  expect(lyricsTab.getAttribute('aria-selected')).toBe('true');
  expect(
    document.querySelector('article:not([hidden])')?.getAttribute('aria-label'),
  ).toBe('ArT aTtaCk');
  expect(document.querySelector('details')).toBeNull();
  expect(currentTitle()).toBe('ArT aTtaCk');
  expect(audioPlayCount()).toBe(1);
  expect((document.querySelector('audio') as HTMLAudioElement).paused).toBe(
    false,
  );
  expect(document.querySelector('img')?.getAttribute('src')).toContain('.webp');
  await click(screen.getByRole('button', { name: 'Next song' }));
  expect(lyricsTab.getAttribute('aria-selected')).toBe('true');
  expect(
    document.querySelector('article:not([hidden])')?.getAttribute('aria-label'),
  ).toBe("Movin' the Union (Remix)");
  await click(screen.getByRole('tab', { name: 'Tracks' }));
  expect((document.querySelector('audio') as HTMLAudioElement).paused).toBe(
    false,
  );
});

it('plays each shuffled song once and goes back through that order', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  await renderMusic();
  const first = currentTitle();
  await click(screen.getByRole('button', { name: 'Shuffle' }));
  expect(currentTitle()).toBe(first);
  const visited = [first];
  for (let index = 0; index < 7; index++) {
    await click(screen.getByRole('button', { name: 'Next song' }));
    visited.push(currentTitle());
  }
  expect(new Set(visited).size).toBe(8);
  expect(
    (screen.getByRole('button', { name: 'Next song' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await click(screen.getByRole('button', { name: 'Previous song' }));
  expect(currentTitle()).toBe(visited[6]);
});

it('wraps the album, repeats one song, permits manual skips, and stops with repeat off', async () => {
  await renderMusic();
  await click(
    screen.getByRole('button', { name: "Play Movin' the Union (Remix)" }),
  );
  await click(screen.getByRole('button', { name: /Repeat off\. Switch/ }));
  await endSong();
  expect(currentTitle()).toBe('Ready, Get Set, U-SET!');
  await click(screen.getByRole('button', { name: /Repeat album\. Switch/ }));
  document.querySelector('audio')!.currentTime = 20;
  await endSong();
  expect(currentTitle()).toBe('Ready, Get Set, U-SET!');
  expect(document.querySelector('audio')!.currentTime).toBe(0);
  await click(screen.getByRole('button', { name: 'Next song' }));
  expect(currentTitle()).toBe('Ops Got It Locked (Radio Version)');
  await click(screen.getByRole('button', { name: /Repeat song\. Switch/ }));
  await click(
    screen.getByRole('button', { name: "Play Movin' the Union (Remix)" }),
  );
  const calls = audioPlayCount();
  await endSong();
  expect(currentTitle()).toBe("Movin' the Union (Remix)");
  expect(audioPlayCount()).toBe(calls);
});

describe('ambiance artwork transitions', () => {
  let images: HTMLImageElement[];
  const originalMatchMedia = Object.getOwnPropertyDescriptor(
    window,
    'matchMedia',
  );
  const backgrounds = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'section[aria-labelledby="music-title"] > [aria-hidden="true"] > div',
      ),
    ).map((layer) => layer.style.backgroundImage);
  const loadPendingImage = async () => {
    const pending = images.findLast((image) => image.onload !== null);
    expect(pending).toBeDefined();
    await act(async () => {
      fireEvent.load(pending!);
    });
  };
  const finishFade = async () => {
    await act(async () => jest.advanceTimersByTime(500));
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    images = [];
    jest.spyOn(window, 'Image').mockImplementation(() => {
      const image = document.createElement('img');
      image.decode = jest.fn().mockResolvedValue(undefined);
      images.push(image);
      return image;
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: jest.fn().mockReturnValue({ matches: false }),
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      Reflect.deleteProperty(window, 'matchMedia');
    }
  });

  it('keeps the old cover until the next is decoded, then fades over it', async () => {
    await renderMusic();
    const first = backgrounds()[0];
    expect(first).toContain('ready-get-set');
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(backgrounds()).toEqual([first]);
    await loadPendingImage();
    expect(backgrounds()).toHaveLength(2);
    expect(backgrounds()[0]).toBe(first);
    const incoming = backgrounds()[1];
    await finishFade();
    expect(backgrounds()).toEqual([incoming]);
  });

  it('ignores a stale load and follows the latest song after a running fade', async () => {
    await renderMusic();
    await click(screen.getByRole('button', { name: 'Next song' }));
    const stale = images.findLast((image) => image.onload !== null)!;
    await click(screen.getByRole('button', { name: 'Next song' }));
    await act(async () => {
      fireEvent.load(stale);
    });
    expect(backgrounds()).toHaveLength(1);
    await loadPendingImage();
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(backgrounds()).toHaveLength(2);
    await finishFade();
    await loadPendingImage();
    await finishFade();
    expect(backgrounds()).toHaveLength(1);
    expect(backgrounds()[0]).toContain('not-like-us-u');
  });

  it('switches decoded covers directly when reduced motion is requested', async () => {
    jest
      .mocked(window.matchMedia)
      .mockReturnValue({ matches: true } as MediaQueryList);
    await renderMusic();
    const first = backgrounds()[0];
    await click(screen.getByRole('button', { name: 'Next song' }));
    await loadPendingImage();
    expect(backgrounds()).toHaveLength(1);
    expect(backgrounds()[0]).not.toBe(first);
  });
});

describe('timed lyrics', () => {
  const activeSection = () =>
    document
      .querySelector('[data-lyric-section][aria-current="true"]')
      ?.getAttribute('data-lyric-section');
  const movePlayback = (seconds: number) => {
    const audio = document.querySelector('audio')!;
    audio.currentTime = seconds;
    fireEvent.timeUpdate(audio);
  };

  it('highlights section boundaries and clears the highlight during the supplied gaps', async () => {
    await renderMusic();
    await click(screen.getByRole('tab', { name: 'Lyrics' }));
    expect(activeSection()).toBe('intro');
    act(() => movePlayback(8));
    expect(activeSection()).toBe('verse-1-1');
    act(() => movePlayback(15));
    expect(activeSection()).toBeUndefined();
    act(() => movePlayback(16));
    expect(activeSection()).toBe('verse-1-2');
    act(() => movePlayback(23.5));
    expect(activeSection()).toBeUndefined();
    act(() => movePlayback(62.7));
    expect(activeSection()).toBe('verse-2-1');
    act(() => movePlayback(191));
    expect(activeSection()).toBeUndefined();
    act(() => movePlayback(193.5));
    expect(activeSection()).toBe('outro-final-line');
    act(() => movePlayback(196));
    expect(activeSection()).toBeUndefined();
  });

  it('seeks to a clicked section after metadata loads and cancels that seek when changing songs', async () => {
    await renderMusic();
    await click(screen.getByRole('tab', { name: 'Lyrics' }));
    await click(screen.getByRole('button', { name: /We’re not just staff/ }));
    const audio = document.querySelector('audio')!;
    Object.defineProperty(audio, 'duration', {
      configurable: true,
      value: 200,
    });
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(94);
    expect(activeSection()).toBe('pre-chorus-2');
    await click(screen.getByRole('button', { name: /We’re more than staff/ }));
    await click(screen.getByRole('button', { name: 'Next song' }));
    audio.currentTime = 0;
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(0);
    expect(activeSection()).toBeUndefined();
    const opsSong = songs.find((song) => song.id === 'ops-got-it-locked')!;
    expect(
      document
        .querySelector('article:not([hidden])')
        ?.getAttribute('aria-label'),
    ).toBe(opsSong.title);
    expect(
      document.querySelector('article:not([hidden]) [data-lyrics]')
        ?.textContent,
    ).toBe(opsSong.timedLyrics![0].text);
  });

  it('follows the Ops sections in order, preserves gaps, and seeks to the bridge', async () => {
    await renderMusic();
    await click(
      screen.getByRole('button', {
        name: 'Play Ops Got It Locked (Radio Version)',
      }),
    );
    await click(screen.getByRole('tab', { name: 'Lyrics' }));
    expect(activeSection()).toBeUndefined();
    const boundaries: [number, string | undefined][] = [
      [1, 'intro'],
      [11, undefined],
      [14, 'verse-1-1'],
      [22.5, 'verse-1-2'],
      [29.8, 'pre-chorus'],
      [37, 'chorus-1-1'],
      [44, undefined],
      [45.6, 'chorus-1-2'],
      [53.3, 'verse-2-1'],
      [60.7, 'verse-2-2'],
      [68.5, 'verse-2-3'],
      [76, 'bridge-1'],
      [83.6, 'bridge-2'],
      [90.7, 'chorus-2-1'],
      [98.8, 'chorus-2-2'],
      [106, undefined],
      [108.4, 'outro'],
      [122, undefined],
    ];
    for (const [seconds, id] of boundaries) {
      act(() => movePlayback(seconds));
      expect(activeSection()).toBe(id);
    }
    await click(
      screen.getByRole('button', { name: /Media services, never late/ }),
    );
    const audio = document.querySelector('audio')!;
    Object.defineProperty(audio, 'duration', {
      configurable: true,
      value: 130,
    });
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(76);
    expect(activeSection()).toBe('bridge-1');
  });

  it('follows automatically and honors device reduced motion without stopping highlighting', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    let reduced = false;
    const listeners = new Set<() => void>();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return reduced;
        },
        addEventListener: (_event: string, listener: () => void) =>
          listeners.add(listener),
        removeEventListener: (_event: string, listener: () => void) =>
          listeners.delete(listener),
      }),
    });
    try {
      await renderMusic();
      const panel = document.querySelector<HTMLElement>('[data-lyrics-panel]')!;
      const scroll = jest.fn();
      panel.scrollTo = scroll;
      await click(screen.getByRole('tab', { name: 'Lyrics' }));
      expect(
        screen.queryByRole('button', { name: 'Follow lyrics' }),
      ).toBeNull();
      expect(scroll).toHaveBeenCalled();
      fireEvent.wheel(panel);
      const calls = scroll.mock.calls.length;
      act(() => movePlayback(8));
      expect(scroll.mock.calls.length).toBeGreaterThan(calls);
      expect(activeSection()).toBe('verse-1-1');
      act(() => {
        reduced = true;
        listeners.forEach((listener) => listener());
      });
      const reducedCalls = scroll.mock.calls.length;
      act(() => movePlayback(16));
      expect(scroll).toHaveBeenCalledTimes(reducedCalls);
      expect(activeSection()).toBe('verse-1-2');
      act(() => {
        reduced = false;
        listeners.forEach((listener) => listener());
      });
      expect(scroll.mock.calls.length).toBeGreaterThan(reducedCalls);
    } finally {
      cleanup();
      if (original) Object.defineProperty(window, 'matchMedia', original);
      else Reflect.deleteProperty(window, 'matchMedia');
    }
  });
});

describe('animated ambiance', () => {
  const adminVideoUrl = songs.find(
    (song) => song.id === 'admin-lo-fi',
  )!.animatedArtworkUrl;
  const originalMatchMedia = Object.getOwnPropertyDescriptor(
    window,
    'matchMedia',
  );
  const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
  let reduced: boolean;
  let hidden: boolean;
  let motionListeners: Set<() => void>;
  const videos = () =>
    Array.from(
      document.querySelectorAll<HTMLVideoElement>(
        'video[data-artwork-video="selected"]',
      ),
    );
  const nextVideo = () =>
    document.querySelector<HTMLVideoElement>(
      'video[data-artwork-video="next"]',
    );

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    reduced = false;
    hidden = false;
    motionListeners = new Set();
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return reduced;
        },
        addEventListener: (_event: string, listener: () => void) =>
          motionListeners.add(listener),
        removeEventListener: (_event: string, listener: () => void) =>
          motionListeners.delete(listener),
      }),
    });
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
    if (originalMatchMedia)
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    else Reflect.deleteProperty(window, 'matchMedia');
    if (originalHidden)
      Object.defineProperty(document, 'hidden', originalHidden);
    else Reflect.deleteProperty(document, 'hidden');
  });

  it('plays the selected silent loop, preloads one paused loop, and keeps animation running when audio is paused', async () => {
    await renderMusic();
    expect(videos()).toHaveLength(1);
    const video = videos()[0];
    expect(nextVideo()?.src).toContain('ops-got-it-locked-loop.mp4');
    expect(nextVideo()?.preload).toBe('auto');
    expect(nextVideo()?.paused).toBe(true);
    expect(document.querySelectorAll('video')).toHaveLength(2);
    expect(video.src).toBe(songs[0].animatedArtworkUrl);
    expect(video.poster).toBe(songs[0].videoPosterUrl);
    expect(nextVideo()?.poster).toBe(songs[1].videoPosterUrl);
    expect(video.src).toContain('ready-get-set-uset-loop.mp4');
    expect(video.muted && video.loop && video.playsInline).toBe(true);
    expect(video.controls).toBe(false);
    expect(video.tabIndex).toBe(-1);
    expect(video.getAttribute('aria-hidden')).toBe('true');
    expect(audioPlayCount()).toBe(0);
    await click(screen.getByRole('button', { name: 'Play' }));
    await click(screen.getByRole('button', { name: 'Pause' }));
    expect(document.querySelector('audio')!.paused).toBe(true);
    expect(video.paused).toBe(false);
    expect(videos()[0]).toBe(video);
    await click(screen.getByRole('button', { name: 'Ambiance mode' }));
    expect(videos()).toHaveLength(0);
    expect(video.getAttribute('src')).toBeNull();
    expect(document.querySelector('[data-player-background]')).toBeNull();
    expect(document.querySelector('img')?.getAttribute('src')).toBe(
      songs[0].artworkUrl,
    );
  });

  it('does not request a video when the page first opens in a hidden tab', async () => {
    hidden = true;
    await renderMusic();
    expect(videos()).toHaveLength(0);
    act(() => {
      hidden = false;
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(videos()).toHaveLength(1);
    expect(videos()[0].paused).toBe(false);
  });

  it('restores the source after React Strict Mode rehearses media cleanup', async () => {
    await act(async () => {
      render(
        <StrictMode>
          <Music />
        </StrictMode>,
      );
    });
    expect(videos()).toHaveLength(1);
    expect(videos()[0].src).toContain('ready-get-set-uset-loop.mp4');
    expect(videos()[0].paused).toBe(false);
  });

  it('shows the selected poster immediately and reuses the preloaded video without a fade', async () => {
    await renderMusic();
    const first = videos()[0];
    const preloaded = nextVideo()!;
    jest.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(videos()).toEqual([preloaded]);
    expect(first.getAttribute('src')).toBeNull();
    expect(nextVideo()).toBeNull();
    expect(
      document.querySelector<HTMLElement>('[data-player-background]')!.style
        .backgroundImage,
    ).toContain(songs[1].videoPosterUrl);
    expect(getComputedStyle(preloaded).opacity).toBe('0');
    await act(async () => {
      fireEvent.playing(preloaded);
    });
    expect(getComputedStyle(preloaded).opacity).toBe('1');
    expect(getComputedStyle(preloaded).animationName).toBe('');
    expect(nextVideo()?.src).toBe(adminVideoUrl);
    expect(videos()[0]).toBe(preloaded);
  });

  it('ignores stale video readiness during rapid selections', async () => {
    await renderMusic();
    jest.mocked(HTMLMediaElement.prototype.play).mockResolvedValue(undefined);
    await click(screen.getByRole('button', { name: 'Next song' }));
    const stale = videos()[0];
    await click(screen.getByRole('button', { name: 'Next song' }));
    const selected = videos()[0];
    expect(selected.src).toBe(adminVideoUrl);
    expect(stale.getAttribute('src')).toBeNull();
    expect(
      document.querySelector<HTMLElement>('[data-player-background]')!.style
        .backgroundImage,
    ).toContain(songs[2].videoPosterUrl);
    await act(async () => {
      fireEvent.playing(stale);
    });
    expect(getComputedStyle(selected).opacity).toBe('0');
    expect(nextVideo()).toBeNull();
    await act(async () => {
      fireEvent.playing(selected);
    });
    expect(getComputedStyle(selected).opacity).toBe('1');
    expect(nextVideo()?.src).toContain('not-like-us-u-loop.mp4');
  });

  it('preloads the next song in shuffle order and wraps only when repeat is enabled', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    await renderMusic();
    await click(screen.getByRole('button', { name: 'Shuffle' }));
    expect(nextVideo()?.src).toBe(adminVideoUrl);
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(videos()[0].src).toBe(adminVideoUrl);
    await click(screen.getByRole('button', { name: 'Shuffle' }));
    await click(
      screen.getByRole('button', { name: "Play Movin' the Union (Remix)" }),
    );
    expect(nextVideo()).toBeNull();
    await click(screen.getByRole('button', { name: /Repeat off\. Switch/ }));
    expect(nextVideo()?.src).toContain('ready-get-set-uset-loop.mp4');
  });

  it('keeps the selected video playing if the next preload fails and retries that track when selected', async () => {
    await renderMusic();
    const selected = videos()[0];
    const preloaded = nextVideo()!;
    act(() => {
      fireEvent.error(preloaded);
    });
    expect(videos()[0]).toBe(selected);
    expect(selected.paused).toBe(false);
    expect(nextVideo()).toBeNull();
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(videos()[0].src).toContain('ops-got-it-locked-loop.mp4');
    expect(videos()[0].paused).toBe(false);
  });

  it.each(['selected', 'next'])(
    'remembers both failed video URLs when %s fails first',
    async (firstFailure) => {
      await renderMusic();
      const selected = videos()[0];
      const preloaded = nextVideo()!;
      const failed =
        firstFailure === 'selected'
          ? [selected, preloaded]
          : [preloaded, selected];
      for (const video of failed) {
        act(() => {
          fireEvent.error(video);
        });
      }
      expect(document.querySelectorAll('video')).toHaveLength(0);
      act(() => {
        hidden = true;
        fireEvent(document, new Event('visibilitychange'));
        jest.advanceTimersByTime(5000);
      });
      act(() => {
        hidden = false;
        fireEvent(document, new Event('visibilitychange'));
      });
      expect(document.querySelectorAll('video')).toHaveLength(0);
      expect(screen.getByRole('status').textContent).toBe('');
      await click(screen.getByRole('button', { name: 'Next song' }));
      expect(videos()[0].src).toContain('ops-got-it-locked-loop.mp4');
      expect(videos()[0]).not.toBe(preloaded);
      expect(nextVideo()?.src).toBe(adminVideoUrl);
    },
  );

  it('pauses in a hidden tab and resumes the same video when visible', async () => {
    await renderMusic();
    const video = videos()[0];
    act(() => {
      hidden = true;
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(video.paused).toBe(true);
    expect(videos()[0]).toBe(video);
    act(() => {
      hidden = false;
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(video.paused).toBe(false);
    expect(videos()[0]).toBe(video);
  });

  it('does not mount videos for reduced motion and responds to device preference changes', async () => {
    reduced = true;
    await renderMusic();
    expect(videos()).toHaveLength(0);
    expect(audioPlayCount()).toBe(0);
    expect(document.querySelector('[data-player-background]')).not.toBeNull();
    act(() => {
      reduced = false;
      motionListeners.forEach((listener) => listener());
    });
    expect(videos()).toHaveLength(1);
    const video = videos()[0];
    act(() => {
      reduced = true;
      motionListeners.forEach((listener) => listener());
    });
    expect(video.paused).toBe(true);
    expect(videos()).toHaveLength(0);
  });

  it('shows the selected artwork when a video fails, and can recover on the next track', async () => {
    await renderMusic();
    const failed = videos()[0];
    act(() => {
      fireEvent.error(failed);
    });
    expect(videos()).toHaveLength(0);
    expect(
      document.querySelector<HTMLElement>('[data-player-background]')!.style
        .backgroundImage,
    ).toContain(songs[0].videoPosterUrl);
    expect(screen.getByRole('button', { name: 'Play' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('');
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(videos()[0].src).toContain('ops-got-it-locked-loop.mp4');
  });

  it('falls back without interrupting the player if the browser rejects video playback', async () => {
    jest
      .mocked(HTMLMediaElement.prototype.play)
      .mockImplementation(function (this: HTMLMediaElement) {
        return this instanceof HTMLVideoElement
          ? Promise.reject(new Error('Playback blocked'))
          : Promise.resolve();
      });
    await act(async () => {
      await renderMusic();
    });
    expect(videos()).toHaveLength(0);
    expect(document.querySelector('[data-player-background]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Play' })).toBeDefined();
  });
});
