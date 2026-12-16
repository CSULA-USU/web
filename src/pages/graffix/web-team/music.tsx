import { useCallback, useEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { Tabs, TabList, Tab, TabPanel } from 'react-tabs';
import {
  FiMusic,
  FiPause,
  FiPlay,
  FiRepeat,
  FiShuffle,
  FiSkipBack,
  FiSkipForward,
  FiSun,
} from 'react-icons/fi';
import { Button, PageMeta, Typography } from 'components';
import { Page } from 'modules';
import { Colors } from 'theme';
import songs from 'data/songs.json';
import { createShuffleOrder, getMediaUrl } from 'lib/music';

const PAGE_DESCRIPTION =
  'Explore the University-Student Union (U-SU) through songs inspired by its departments and created in collaboration with their staff.';

// Album order is intentional; keep the playlist and previous/next controls in sync.
const playlist = songs.map((song) => ({
  ...song,
  audioUrl: getMediaUrl(song.url),
  artworkUrl: getMediaUrl(song.artworkUrl),
  animatedArtworkUrl: getMediaUrl(song.animatedArtworkUrl),
  videoPosterUrl: getMediaUrl(song.videoPosterUrl),
}));
const albumOrder = playlist.flatMap((song, index) =>
  song.audioUrl ? [index] : [],
);
type RepeatMode = 'off' | 'all' | 'one';
const repeatLabels = {
  off: 'Repeat off',
  all: 'Repeat album',
  one: 'Repeat song',
};
const formatTime = (seconds: number) => {
  const wholeSeconds = Number.isFinite(seconds)
    ? Math.max(0, Math.floor(seconds))
    : 0;
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(
    2,
    '0',
  )}`;
};

const MusicSection = styled.section<{ $ambiance: boolean }>`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: ${(p) =>
    p.$ambiance ? Colors.greyDarkest : Colors.greyLightest};
  transition: background-color 600ms ease;
  padding: clamp(24px, 5vw, 72px) 20px;
  min-height: 75vh;
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    /* Even a white cover stays dark enough for the white heading and copy. */
    background: rgba(0, 0, 0, 0.58);
    opacity: ${(p) => (p.$ambiance ? 1 : 0)};
    transition: opacity 600ms ease;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &::after {
      transition: none;
    }
  }
  button,
  summary,
  input {
    &:focus-visible {
      outline: 3px solid ${Colors.blue};
      outline-offset: 4px;
    }
  }
`;
const AmbianceBackdrop = styled.div<{ $enabled: boolean }>`
  position: absolute;
  inset: -90px;
  z-index: 0;
  pointer-events: none;
  filter: blur(72px) saturate(1.6);
  opacity: ${(p) => (p.$enabled ? 0.85 : 0)};
  transition: opacity 600ms ease;
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;
const AMBIANCE_FADE_MS = 500;
const fadeArtwork = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;
const AmbianceArtwork = styled.div<{ $incoming?: boolean }>`
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  animation-name: ${(p) => (p.$incoming ? fadeArtwork : 'none')};
  animation-duration: ${AMBIANCE_FADE_MS}ms;
  animation-timing-function: ease-in-out;
  animation-fill-mode: both;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

function AmbianceBackground({
  artworkUrl,
  enabled,
}: {
  artworkUrl: string;
  enabled: boolean;
}) {
  // Render the first cover on the server so ambiance does not wait for hydration.
  const [layers, setLayers] = useState({ current: artworkUrl, incoming: '' });

  useEffect(() => {
    // Finish an ongoing fade before following the latest selection, so rapid skips never replace a partially visible image or show an unloaded cover.
    if (!artworkUrl || artworkUrl === layers.current || layers.incoming) return;
    let cancelled = false;
    const image = new window.Image();
    image.onload = async () => {
      try {
        if (image.decode) await image.decode();
      } catch {
        return;
      }
      if (cancelled) return;
      if (
        !layers.current ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        setLayers({ current: artworkUrl, incoming: '' });
      } else {
        setLayers({ current: layers.current, incoming: artworkUrl });
      }
    };
    image.src = artworkUrl;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [artworkUrl, layers]);

  useEffect(() => {
    if (!layers.incoming) return;
    const timeout = window.setTimeout(() => {
      setLayers({ current: layers.incoming, incoming: '' });
    }, AMBIANCE_FADE_MS);
    return () => window.clearTimeout(timeout);
  }, [layers.incoming]);

  return (
    <AmbianceBackdrop aria-hidden="true" $enabled={enabled && !!artworkUrl}>
      {[layers.current, layers.incoming].map((url, index) =>
        url ? (
          <AmbianceArtwork
            key={index}
            $incoming={index === 1}
            style={{ backgroundImage: `url(${JSON.stringify(url)})` }}
          />
        ) : null,
      )}
    </AmbianceBackdrop>
  );
}
const MusicInner = styled.div`
  position: relative;
  z-index: 2;
  max-width: 1120px;
  margin: 0 auto;
`;
const AlbumHeader = styled.header`
  border-top: 5px solid ${Colors.primary};
  padding-top: 24px;
  margin-bottom: 36px;
`;
const HeadingRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 16px;
`;
const AmbianceToggle = styled(Button)`
  && {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 6px 10px;
    font-size: 12px;
    line-height: 1.25;
    flex-shrink: 0;
  }
  &:hover:not(:disabled) {
    opacity: 1;
    background: ${Colors.primary};
    color: ${Colors.black};
  }
  &&[aria-pressed='true']:focus-visible {
    outline-color: ${Colors.white};
  }
  svg {
    display: block;
  }
`;
const PlayerGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 32px;
  align-items: start;
  @media (max-width: 768px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;
const PlayerPanel = styled.section<{ $ambiance: boolean }>`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: clamp(20px, 4vw, 36px);
  background: ${(p) => (p.$ambiance ? Colors.greyDarkest : Colors.white)};
  color: ${(p) => (p.$ambiance ? Colors.white : Colors.black)};
  border: 1px solid ${Colors.greyLighter};
  border-radius: 16px;
  min-width: 0;
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    /* White controls must stay readable even over the brightest video frame. */
    background: linear-gradient(
      to bottom,
      transparent 35%,
      rgba(0, 0, 0, 0.14) 52%,
      rgba(0, 0, 0, 0.74) 68%,
      rgba(0, 0, 0, 0.9) 100%
    );
    display: ${(p) => (p.$ambiance ? 'block' : 'none')};
  }
  > :not([data-player-background]) {
    position: relative;
  }
  [data-artwork-spacer] {
    /* Keep the original player height when the cover becomes a background. */
    visibility: ${(p) => (p.$ambiance ? 'hidden' : 'visible')};
  }
  input {
    accent-color: ${(p) => (p.$ambiance ? Colors.primary : Colors.black)};
  }
  [data-playback-times] {
    color: ${(p) => (p.$ambiance ? Colors.white : Colors.greyMid)};
  }
`;
const PlayerBackground = styled.div`
  position: absolute;
  inset: 0;
  z-index: -2;
  pointer-events: none;
  background-size: cover;
  background-position: center;
`;
const LoopVideo = styled.video<{ $ready: boolean }>`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  opacity: ${(p) => (p.$ready ? 1 : 0)};
`;
type VideoSource = { url: string; poster: string };

function ArtworkLoop({
  source,
  selected,
  visible,
  onReady,
  onFailure,
}: {
  source: VideoSource;
  selected: boolean;
  visible: boolean;
  onReady: (url: string) => void;
  onFailure: (url: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.getAttribute('src') !== source.url) {
      video.src = source.url;
    }
    return () => {
      // Removing an old loop must also cancel its outstanding media download.
      video?.removeAttribute('src');
      video?.load();
    };
  }, [source.url]);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    if (visible && selected) {
      video.muted = true;
      void video.play().catch(() => {
        if (!cancelled) onFailure(source.url);
      });
    } else {
      video.pause();
    }
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [visible, selected, source.url, onFailure]);

  return (
    // The loop is silent decoration; lyrics and audio have their own controls.
    <LoopVideo
      ref={videoRef}
      src={source.url}
      poster={source.poster}
      muted
      loop
      playsInline
      preload={selected ? 'none' : 'auto'}
      aria-hidden="true"
      tabIndex={-1}
      data-artwork-video={selected ? 'selected' : 'next'}
      $ready={selected && ready}
      onPlaying={() => {
        setReady(true);
        onReady(source.url);
      }}
      onError={() => onFailure(source.url)}
    />
  );
}

function AnimatedArtwork({
  videoUrl,
  posterUrl,
  nextVideoUrl,
  nextPosterUrl,
}: {
  videoUrl: string;
  posterUrl: string;
  nextVideoUrl: string;
  nextPosterUrl: string;
}) {
  const [visibility, setVisibility] = useState({
    visible: false,
    hasBeenVisible: false,
  });
  const [readyUrl, setReadyUrl] = useState('');
  const [selectionUrl, setSelectionUrl] = useState(videoUrl);
  const [failedVideos, setFailedVideos] = useState({
    selection: videoUrl,
    urls: [] as string[],
  });

  if (selectionUrl !== videoUrl) {
    setSelectionUrl(videoUrl);
    setReadyUrl('');
    setFailedVideos({ selection: videoUrl, urls: [] });
  }

  useEffect(() => {
    const updateVisibility = () =>
      setVisibility((previous) => ({
        visible: !document.hidden,
        hasBeenVisible: previous.hasBeenVisible || !document.hidden,
      }));
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () =>
      document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  const handleReady = useCallback(
    (url: string) => {
      if (url === videoUrl) setReadyUrl(url);
    },
    [videoUrl],
  );
  const handleFailure = useCallback(
    (url: string) => {
      // Remember every failure until selection changes; forgetting either slot
      // would remount it when the other slot fails during the same outage.
      setFailedVideos((previous) =>
        previous.selection !== videoUrl || previous.urls.includes(url)
          ? previous
          : { ...previous, urls: [...previous.urls, url] },
      );
    },
    [videoUrl],
  );

  if (!visibility.hasBeenVisible) return null;
  const selected = { url: videoUrl, poster: posterUrl };
  // Keep at most one paused loop ahead, and prioritize the selected video's startup.
  // A URL key lets that same buffered element become selected without reloading it.
  const next =
    visibility.visible &&
    nextVideoUrl &&
    nextVideoUrl !== videoUrl &&
    readyUrl === videoUrl
      ? { url: nextVideoUrl, poster: nextPosterUrl }
      : null;
  return (
    <>
      {[selected, next].map((source) =>
        source &&
        !(
          failedVideos.selection === videoUrl &&
          failedVideos.urls.includes(source.url)
        ) ? (
          <ArtworkLoop
            key={source.url}
            source={source}
            selected={source.url === videoUrl}
            visible={visibility.visible}
            onReady={handleReady}
            onFailure={handleFailure}
          />
        ) : null,
      )}
    </>
  );
}
const Artwork = styled.div`
  width: 100%;
  aspect-ratio: 1;
  background: ${Colors.greyDarkest};
  border-radius: 10px;
  display: grid;
  place-items: center;
  margin-bottom: 24px;
  overflow: hidden;
  svg {
    color: ${Colors.primary};
    width: 80px;
    height: 80px;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
`;
const scrollTitle = keyframes`
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
`;
const TitleViewport = styled.h2`
  min-width: 0;
  margin: 0;
  height: 1.4em;
  line-height: 1.4;
  font-size: 30px;
  font-weight: 700;
  overflow-x: hidden;
  overflow-y: hidden;
  white-space: nowrap;
  &:hover > div,
  &:focus-within > div {
    animation-play-state: paused;
  }
  &:focus-visible {
    outline: 3px solid ${Colors.blue};
    outline-offset: 4px;
  }
  @media (prefers-reduced-motion: reduce) {
    overflow-x: auto;
  }
  @media (max-width: 768px) {
    font-size: 22px;
  }
`;
const TitleTrack = styled.div<{ $scrolls: boolean; $duration: number }>`
  display: inline-flex;
  width: max-content;
  gap: 40px;
  padding-right: ${(p) => (p.$scrolls ? '40px' : '0')};
  animation-name: ${(p) => (p.$scrolls ? scrollTitle : 'none')};
  animation-duration: ${(p) => p.$duration}s;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
  &::after {
    content: ${(p) => (p.$scrolls ? 'attr(data-title)' : 'none')};
  }
  @media (prefers-reduced-motion: reduce) {
    animation: none;
    padding-right: 0;
    &::after {
      display: none;
    }
  }
`;

function ScrollingSongTitle({ title }: { title: string }) {
  const viewportRef = useRef<HTMLHeadingElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflowWidth, setOverflowWidth] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const width = text.getBoundingClientRect().width;
      setOverflowWidth(width > viewport.clientWidth + 1 ? width : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [title]);

  return (
    <TitleViewport
      ref={viewportRef}
      id="now-playing-title"
      aria-label={title}
      title={title}
      tabIndex={overflowWidth ? 0 : undefined}
    >
      <TitleTrack
        key={title}
        $scrolls={overflowWidth > 0}
        $duration={Math.max(10, (overflowWidth + 40) / 35)}
        data-title={title}
        aria-hidden="true"
      >
        <span ref={textRef}>{title}</span>
      </TitleTrack>
    </TitleViewport>
  );
}
const Controls = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(2px, 1vw, 12px);
  margin: 24px 0;
  @media (max-width: 768px) {
    grid-column: 1 / -1;
    margin: 16px 0 12px;
  }
`;
const ControlButton = styled(Button)`
  /* Override shared text-button sizing and hover styles consistently, including
     after touch taps where browsers can keep :hover active until the next tap. */
  && {
    position: relative;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    box-sizing: border-box;
    width: clamp(44px, 4vw, 52px);
    height: clamp(44px, 4vw, 52px);
    min-width: 44px;
    min-height: 44px;
    flex-shrink: 0;
    padding: 0;
    line-height: 1;
    background: ${Colors.transparent};
    color: ${Colors.black};
    border: 1px solid ${Colors.black};
    box-shadow: none;
  }
  svg {
    display: block;
    flex-shrink: 0;
  }
  &&:hover {
    opacity: 1;
  }
  &&[data-overlay='true'] {
    background: ${Colors.black};
    color: ${Colors.white};
    border-color: ${Colors.white};
    &:focus-visible {
      outline-color: ${Colors.white};
    }
  }
  &&:active:not(:disabled) {
    background: ${Colors.primary};
    color: ${Colors.black};
  }
  /* Enabled modes need a persistent indicator without keeping the button filled. */
  &&[aria-pressed='true']::after {
    content: '';
    position: absolute;
    bottom: 4px;
    left: calc(50% - 2px);
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  &&:disabled {
    cursor: not-allowed;
    background: ${Colors.greyLighter};
    border-color: ${Colors.greyLighter};
    color: ${Colors.grey};
  }
`;
const RepeatBadge = styled.span`
  position: absolute;
  top: 2px;
  right: 5px;
  font-size: 12px;
  font-weight: 700;
`;
const SeekBar = styled.input`
  grid-column: 1 / -1;
  width: 100%;
  height: 32px;
  accent-color: ${Colors.black};
  cursor: pointer;
`;
const TimeRow = styled.div`
  grid-column: 1 / -1;
  display: flex;
  justify-content: space-between;
  font-variant-numeric: tabular-nums;
  color: ${Colors.greyMid};
  font-size: 14px;
`;
const PlaybackStatus = styled.p`
  /* Reserve one line so buffering cannot resize the panel and rescale its
     background video. */
  min-height: 1.5em;
  margin: 0.5em 0 0;
  line-height: 1.5;
`;
const TrackList = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0;
`;
const TrackButton = styled.button<{ $selected: boolean }>`
  width: 100%;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 24px;
  gap: 12px;
  align-items: center;
  text-align: left;
  padding: 18px 12px;
  min-height: 64px;
  font: inherit;
  font-weight: ${(p) => (p.$selected ? 700 : 400)};
  color: ${Colors.black};
  border: 0;
  border-bottom: 1px solid ${Colors.greyLighter};
  background: ${(p) => (p.$selected ? Colors.primary : Colors.transparent)};
  cursor: pointer;
  &:hover {
    background: ${Colors.primary};
  }
  &&:focus-visible {
    outline-offset: -4px;
  }
  span {
    overflow-wrap: anywhere;
  }
  @media (max-width: 768px) {
    height: 4.75rem;
    min-height: 4.75rem;
    padding: 12px;
    span:nth-child(2) {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
`;
const TrackRow = styled.li<{ $selected: boolean }>`
  background: ${(p) => (p.$selected ? Colors.primary : Colors.transparent)};
`;
const LyricSectionButton = styled.button<{ $active: boolean }>`
  display: block;
  width: 100%;
  padding: 16px;
  margin-bottom: 12px;
  border: 0;
  border-left: 4px solid
    ${(p) => (p.$active ? Colors.black : Colors.transparent)};
  border-radius: 4px;
  font: inherit;
  color: ${Colors.black};
  text-align: left;
  background: ${(p) => (p.$active ? Colors.primary : Colors.transparent)};
  cursor: pointer;
  &:hover {
    background: ${Colors.primary};
  }
  &&:focus-visible {
    outline-offset: -3px;
  }
  > span {
    display: block;
  }
`;
const AlbumReader = styled.section`
  /* Let the player alone size the grid rows, then fill that height.
     Containment prevents a long track list or lyrics from stretching it. */
  contain: size;
  align-self: stretch;
  min-height: 0;
  min-width: 0;
  padding: 24px;
  background: ${Colors.white};
  border: 1px solid ${Colors.greyLighter};
  border-radius: 16px;
  .react-tabs {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .react-tabs__tab-list {
    display: flex;
    flex-shrink: 0;
    gap: 16px;
    list-style: none;
    padding: 0;
    margin: 0 0 24px;
    border-bottom: 1px solid ${Colors.greyLighter};
  }
  .react-tabs__tab {
    padding: 12px 16px;
    font-size: 22px;
    font-weight: 700;
    border-bottom: 4px solid transparent;
    cursor: pointer;
    &[aria-selected='true'] {
      border-bottom-color: ${Colors.black};
    }
    &:hover {
      background: ${Colors.primary};
      color: ${Colors.black};
    }
    &:focus-visible {
      outline: 3px solid ${Colors.blue};
      outline-offset: -3px;
    }
  }
  /* Keep both panels rendered for indexing; the matched reading area prevents a
     tab switch or a longer song's lyrics from moving the rest of the page. */
  .react-tabs__tab-panel {
    display: none;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    &:focus-visible {
      outline: 3px solid ${Colors.blue};
      outline-offset: -3px;
    }
  }
  .react-tabs__tab-panel--selected {
    display: block;
  }
  [data-lyrics] {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 18px;
    line-height: 1.9;
  }
  @media (max-width: 768px) {
    /* Stacked panels need independent heights: artwork can grow while the
       reader keeps exactly four rows visible, including at larger text sizes. */
    contain: none;
    padding: 20px;
    .react-tabs {
      height: auto;
    }
    .react-tabs__tab-panel {
      flex: none;
      height: calc(4 * 4.75rem);
    }
  }
`;

export default function Music() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const pendingLyricSeek = useRef<number | null>(null);
  const playRequest = useRef(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [playbackOrder, setPlaybackOrder] = useState(albumOrder);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const [failedArtwork, setFailedArtwork] = useState('');
  const [isAmbianceOn, setIsAmbianceOn] = useState(true);
  const [readerTab, setReaderTab] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [motionPreferenceReady, setMotionPreferenceReady] = useState(false);
  const song = playlist[selectedIndex];
  // End times are exclusive so adjacent sections never highlight together.
  const activeLyricSection = song.timedLyrics?.find(
    (section) => currentTime >= section.start && currentTime < section.end,
  );
  const activeLyricSectionId = activeLyricSection?.id;
  const queuePosition = playbackOrder.indexOf(selectedIndex);
  const canGoBack =
    queuePosition > 0 || (repeatMode === 'all' && playbackOrder.length > 0);
  const canGoForward =
    queuePosition < playbackOrder.length - 1 ||
    (repeatMode === 'all' && playbackOrder.length > 0);
  const nextTrackIndex =
    playbackOrder[queuePosition + 1] ??
    (repeatMode === 'all' ? playbackOrder[0] : undefined);
  const nextTrack =
    nextTrackIndex === undefined ? undefined : playlist[nextTrackIndex];
  const imageUrl = song.artworkUrl;
  const ambianceArtworkUrl = imageUrl !== failedArtwork ? imageUrl : '';
  const ambiancePosterUrl = song.videoPosterUrl || ambianceArtworkUrl;

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updatePreference = () => {
      setReduceMotion(preference?.matches ?? false);
      setMotionPreferenceReady(true);
    };
    updatePreference();
    preference?.addEventListener?.('change', updatePreference);
    return () => preference?.removeEventListener?.('change', updatePreference);
  }, []);

  useEffect(() => {
    const panel = readerRef.current?.querySelector<HTMLElement>(
      '[data-lyrics-panel]',
    );
    if (panel) panel.scrollTop = 0;
  }, [selectedIndex]);

  useEffect(() => {
    if (
      readerTab !== 1 ||
      reduceMotion ||
      !activeLyricSectionId ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const panel = readerRef.current?.querySelector<HTMLElement>(
      '[data-lyrics-panel]',
    );
    const section = panel?.querySelector<HTMLElement>(
      '[data-lyric-section][aria-current="true"]',
    );
    if (!panel?.scrollTo || !section) return;
    // Scroll only the reading panel; scrollIntoView could move the whole page.
    panel.scrollTo({
      top:
        panel.scrollTop +
        section.getBoundingClientRect().top -
        panel.getBoundingClientRect().top,
      behavior: 'smooth',
    });
  }, [activeLyricSectionId, reduceMotion, readerTab, selectedIndex]);

  useEffect(() => {
    // Warm both covers and first-frame posters so either player mode can switch
    // tracks without waiting for its loading image.
    playlist.forEach((track) => {
      [track.artworkUrl, track.videoPosterUrl].forEach((url) => {
        if (!url) return;
        const image = new window.Image();
        image.src = url;
      });
    });
  }, []);

  async function playSong(index: number, lyricStart?: number) {
    const audio = audioRef.current;
    const selectedSong = playlist[index];
    if (!audio) return;
    const request = ++playRequest.current;
    setError('');
    const changingSong =
      index !== selectedIndex ||
      audio.getAttribute('src') !== selectedSong.audioUrl;
    if (changingSong || audio.error) {
      // A failed media element needs load() before it can play again, but a
      // healthy pause/resume must retain its buffer and playback position.
      const resumeAt = lyricStart ?? (changingSong ? 0 : audio.currentTime);
      audio.pause();
      setSelectedIndex(index);
      pendingLyricSeek.current =
        resumeAt > 0 || lyricStart !== undefined ? resumeAt : null;
      setCurrentTime(resumeAt);
      setDuration(0);
      if (changingSong) {
        if (selectedSong.audioUrl) audio.src = selectedSong.audioUrl;
        else audio.removeAttribute('src');
      }
      audio.load();
    }
    if (lyricStart !== undefined) {
      setCurrentTime(lyricStart);
      if (audio.readyState >= 1) {
        audio.currentTime = lyricStart;
        pendingLyricSeek.current = null;
      } else {
        pendingLyricSeek.current = lyricStart;
      }
    }
    if (!selectedSong.audioUrl) {
      setIsLoading(false);
      setError('This song is not available yet.');
      return;
    }
    setIsLoading(audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
    try {
      await audio.play();
      if (request === playRequest.current) setIsLoading(false);
    } catch {
      if (request !== playRequest.current) return;
      setIsLoading(false);
      setError(
        'Unable to play this song. Please try again or select another track.',
      );
    }
  }

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused || isLoading) {
      ++playRequest.current;
      audio.pause();
      setIsLoading(false);
    } else {
      void playSong(selectedIndex);
    }
  }

  function skipSong(direction: -1 | 1) {
    if (!playbackOrder.length) return;
    const nextPosition = queuePosition + direction;
    if (
      repeatMode !== 'all' &&
      (nextPosition < 0 || nextPosition >= playbackOrder.length)
    )
      return;
    const nextIndex =
      playbackOrder[
        (nextPosition + playbackOrder.length) % playbackOrder.length
      ];
    if (nextIndex === selectedIndex && audioRef.current)
      audioRef.current.currentTime = 0;
    void playSong(nextIndex);
  }

  function toggleShuffle() {
    setPlaybackOrder(
      shuffle ? albumOrder : createShuffleOrder(albumOrder, selectedIndex),
    );
    setShuffle(!shuffle);
  }

  function cycleRepeat() {
    setRepeatMode(
      repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off',
    );
  }

  return (
    <Page>
      <PageMeta
        title="mU-SUsic | Graffix"
        description="Explore the University-Student Union (U-SU) through songs inspired by its departments and created in collaboration with their staff."
        path="/graffix/web-team/music"
      />
      <MusicSection $ambiance={isAmbianceOn} aria-labelledby="music-title">
        <AmbianceBackground
          enabled={isAmbianceOn}
          artworkUrl={ambianceArtworkUrl}
        />
        <MusicInner>
          <AlbumHeader>
            <HeadingRow>
              <Typography
                as="h1"
                id="music-title"
                variant="pageHeader"
                margin="0"
                color={isAmbianceOn ? 'white' : 'black'}
              >
                mU-SUsic
              </Typography>
              <AmbianceToggle
                type="button"
                variant={isAmbianceOn ? 'primary' : 'outline'}
                aria-label="Ambiance mode"
                aria-pressed={isAmbianceOn}
                title={isAmbianceOn ? 'Turn ambiance off' : 'Turn ambiance on'}
                onClick={() => setIsAmbianceOn(!isAmbianceOn)}
              >
                <FiSun aria-hidden="true" size={16} />
                Ambiance
              </AmbianceToggle>
            </HeadingRow>
            <Typography
              variant="copy"
              lineHeight="1.7"
              style={{ maxWidth: '68ch' }}
              color={isAmbianceOn ? 'white' : 'black'}
            >
              {PAGE_DESCRIPTION}
            </Typography>
          </AlbumHeader>
          <PlayerGrid>
            <PlayerPanel
              $ambiance={isAmbianceOn}
              aria-labelledby="now-playing-title"
            >
              {isAmbianceOn && (
                <PlayerBackground
                  data-player-background
                  aria-hidden="true"
                  style={{
                    backgroundImage: ambiancePosterUrl
                      ? `url(${JSON.stringify(ambiancePosterUrl)})`
                      : undefined,
                  }}
                >
                  {motionPreferenceReady &&
                    !reduceMotion &&
                    song.animatedArtworkUrl && (
                      <AnimatedArtwork
                        videoUrl={song.animatedArtworkUrl}
                        posterUrl={ambiancePosterUrl}
                        nextVideoUrl={nextTrack?.animatedArtworkUrl ?? ''}
                        nextPosterUrl={
                          nextTrack?.videoPosterUrl ||
                          nextTrack?.artworkUrl ||
                          ''
                        }
                      />
                    )}
                </PlayerBackground>
              )}
              <Artwork data-artwork-spacer>
                {imageUrl && failedArtwork !== imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={`Artwork for ${song.title}`}
                    onError={() => setFailedArtwork(imageUrl)}
                  />
                ) : (
                  <FiMusic aria-label="Album artwork unavailable" role="img" />
                )}
              </Artwork>
              <ScrollingSongTitle title={song.title} />
              <Controls>
                <ControlButton
                  data-overlay={isAmbianceOn}
                  variant="outline"
                  aria-label="Shuffle"
                  title={shuffle ? 'Shuffle on' : 'Shuffle off'}
                  aria-pressed={shuffle}
                  onClick={toggleShuffle}
                >
                  <FiShuffle aria-hidden="true" size={22} />
                </ControlButton>
                <ControlButton
                  data-overlay={isAmbianceOn}
                  variant="outline"
                  aria-label="Previous song"
                  disabled={!canGoBack}
                  onClick={() => skipSong(-1)}
                >
                  <FiSkipBack aria-hidden="true" size={22} />
                </ControlButton>
                <ControlButton
                  data-overlay={isAmbianceOn}
                  variant="outline"
                  aria-label={isPlaying || isLoading ? 'Pause' : 'Play'}
                  disabled={!song.audioUrl}
                  onClick={togglePlayback}
                >
                  <>
                    {isPlaying || isLoading ? (
                      <FiPause aria-hidden="true" size={22} />
                    ) : (
                      <FiPlay aria-hidden="true" size={22} />
                    )}
                  </>
                </ControlButton>
                <ControlButton
                  data-overlay={isAmbianceOn}
                  variant="outline"
                  aria-label="Next song"
                  disabled={!canGoForward}
                  onClick={() => skipSong(1)}
                >
                  <FiSkipForward aria-hidden="true" size={22} />
                </ControlButton>
                <ControlButton
                  data-overlay={isAmbianceOn}
                  variant="outline"
                  aria-label={`${
                    repeatLabels[repeatMode]
                  }. Switch to ${repeatLabels[
                    repeatMode === 'off'
                      ? 'all'
                      : repeatMode === 'all'
                      ? 'one'
                      : 'off'
                  ].toLowerCase()}`}
                  title={repeatLabels[repeatMode]}
                  aria-pressed={repeatMode !== 'off'}
                  onClick={cycleRepeat}
                >
                  <FiRepeat aria-hidden="true" size={22} />
                  {repeatMode === 'one' && (
                    <RepeatBadge aria-hidden="true">1</RepeatBadge>
                  )}
                </ControlButton>
              </Controls>
              <SeekBar
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={Math.min(currentTime, duration)}
                disabled={!duration}
                aria-label="Song position"
                aria-valuetext={`${formatTime(currentTime)} of ${formatTime(
                  duration,
                )}`}
                onChange={(event) => {
                  const seconds = Number(event.target.value);
                  if (audioRef.current && duration) {
                    audioRef.current.currentTime = seconds;
                    setCurrentTime(seconds);
                  }
                }}
              />
              <TimeRow data-playback-times aria-hidden="true">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </TimeRow>
              <PlaybackStatus role="status">
                {error || (isLoading ? 'Loading song…' : '')}
              </PlaybackStatus>
              {/* Lyrics live in the adjacent tab panel; audio starts only on interaction. */}
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <audio
                ref={audioRef}
                preload="none"
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onPlaying={() => setIsLoading(false)}
                onWaiting={() => setIsLoading(true)}
                onLoadedMetadata={(event) => {
                  const audio = event.currentTarget;
                  const length = Number.isFinite(audio.duration)
                    ? audio.duration
                    : 0;
                  setDuration(length);
                  if (pendingLyricSeek.current !== null && length) {
                    audio.currentTime = Math.min(
                      pendingLyricSeek.current,
                      length,
                    );
                    setCurrentTime(audio.currentTime);
                    pendingLyricSeek.current = null;
                  }
                }}
                onDurationChange={(event) =>
                  setDuration(
                    Number.isFinite(event.currentTarget.duration)
                      ? event.currentTarget.duration
                      : 0,
                  )
                }
                onTimeUpdate={(event) =>
                  setCurrentTime(event.currentTarget.currentTime)
                }
                onEnded={() => {
                  setIsPlaying(false);
                  setIsLoading(false);
                  if (repeatMode === 'one') {
                    if (audioRef.current) audioRef.current.currentTime = 0;
                    void playSong(selectedIndex);
                  } else {
                    skipSong(1);
                  }
                }}
                onError={() => {
                  ++playRequest.current;
                  setIsPlaying(false);
                  setIsLoading(false);
                  setError(
                    'Unable to load this song. Please try again or select another track.',
                  );
                }}
              />
            </PlayerPanel>
            <AlbumReader ref={readerRef} aria-label="Album tracks and lyrics">
              <Tabs
                forceRenderTabPanel
                selectedIndex={readerTab}
                onSelect={setReaderTab}
              >
                <TabList aria-label="Album content">
                  <Tab>Tracks</Tab>
                  <Tab>Lyrics</Tab>
                </TabList>
                <TabPanel>
                  <TrackList aria-label="Album tracks">
                    {playlist.map((track, index) => (
                      <TrackRow
                        key={track.id}
                        $selected={index === selectedIndex}
                      >
                        <TrackButton
                          type="button"
                          title={track.title}
                          $selected={index === selectedIndex}
                          aria-current={
                            index === selectedIndex ? 'true' : undefined
                          }
                          aria-label={`${
                            index === selectedIndex && isPlaying
                              ? 'Pause'
                              : 'Play'
                          } ${track.title}`}
                          onClick={() =>
                            index === selectedIndex
                              ? togglePlayback()
                              : void playSong(index)
                          }
                        >
                          <span aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span>{track.title}</span>
                          {index === selectedIndex && isPlaying ? (
                            <FiPause aria-hidden="true" />
                          ) : (
                            <FiPlay aria-hidden="true" />
                          )}
                        </TrackButton>
                      </TrackRow>
                    ))}
                  </TrackList>
                </TabPanel>
                <TabPanel data-lyrics-panel>
                  {playlist.map((track, index) => (
                    <article
                      key={track.id}
                      aria-label={track.title}
                      hidden={index !== selectedIndex}
                    >
                      {track.timedLyrics?.length ? (
                        <>
                          {track.timedLyrics.map((section) => {
                            const active =
                              index === selectedIndex &&
                              section.id === activeLyricSectionId;
                            return (
                              <LyricSectionButton
                                key={section.id}
                                type="button"
                                data-lyric-section={section.id}
                                $active={active}
                                aria-current={active ? 'true' : undefined}
                                title={`Play from ${formatTime(section.start)}`}
                                onClick={() =>
                                  void playSong(index, section.start)
                                }
                              >
                                <span data-lyrics>{section.text}</span>
                              </LyricSectionButton>
                            );
                          })}
                        </>
                      ) : (
                        <p data-lyrics>
                          {track.lyrics || 'Lyrics coming soon.'}
                        </p>
                      )}
                    </article>
                  ))}
                </TabPanel>
              </Tabs>
            </AlbumReader>
          </PlayerGrid>
        </MusicInner>
      </MusicSection>
    </Page>
  );
}
