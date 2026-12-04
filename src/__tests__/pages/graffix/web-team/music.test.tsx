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
import type { ReactNode } from 'react';
import Music from 'pages/graffix/web-team/music';

const click = async (button: HTMLElement) => {
  await act(async () => {
    fireEvent.click(button);
  });
};
const currentTitle = () =>
  document.querySelector('#now-playing-title')?.textContent;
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
      fireEvent.play(this);
      fireEvent.playing(this);
      return Promise.resolve();
    });
  jest
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(function (this: HTMLMediaElement) {
      Object.defineProperty(this, 'paused', {
        configurable: true,
        value: true,
      });
      fireEvent.pause(this);
    });
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

it('switches to the selected song lyrics without interrupting playback', async () => {
  render(<Music />);
  await click(screen.getByRole('button', { name: 'Play ArT aTtaCk' }));
  const lyricsTab = screen.getByRole('tab', { name: 'Lyrics' });
  await click(lyricsTab);
  expect(lyricsTab.getAttribute('aria-selected')).toBe('true');
  expect(
    document.querySelector('article:not([hidden])')?.getAttribute('aria-label'),
  ).toBe('ArT aTtaCk');
  expect(document.querySelector('details')).toBeNull();
  expect(currentTitle()).toBe('ArT aTtaCk');
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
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
  render(<Music />);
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
  render(<Music />);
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
  const calls = (HTMLMediaElement.prototype.play as jest.Mock).mock.calls
    .length;
  await endSong();
  expect(currentTitle()).toBe("Movin' the Union (Remix)");
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(calls);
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
  const finishFade = () => act(() => jest.advanceTimersByTime(1000));

  beforeEach(() => {
    jest.useFakeTimers();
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
    render(<Music />);
    const first = backgrounds()[0];
    expect(first).toContain('ready-get-set');
    await click(screen.getByRole('button', { name: 'Next song' }));
    expect(backgrounds()).toEqual([first]);
    await loadPendingImage();
    expect(backgrounds()).toHaveLength(2);
    expect(backgrounds()[0]).toBe(first);
    const incoming = backgrounds()[1];
    finishFade();
    expect(backgrounds()).toEqual([incoming]);
  });

  it('ignores a stale load and follows the latest song after a running fade', async () => {
    render(<Music />);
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
    finishFade();
    await loadPendingImage();
    finishFade();
    expect(backgrounds()).toHaveLength(1);
    expect(backgrounds()[0]).toContain('not-like-us-u');
  });

  it('switches decoded covers directly when reduced motion is requested', async () => {
    jest
      .mocked(window.matchMedia)
      .mockReturnValue({ matches: true } as MediaQueryList);
    render(<Music />);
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
    render(<Music />);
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
    render(<Music />);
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
    expect(
      document.querySelector('article:not([hidden]) [data-lyrics]')
        ?.textContent,
    ).toContain('El edificio no duerme — y tampoco nosotros');
  });

  it('follows the Ops sections in order, preserves gaps, and seeks to the bridge', async () => {
    render(<Music />);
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
      render(<Music />);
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
