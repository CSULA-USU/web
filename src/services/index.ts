import { StatusType } from 'atoms';
import { supabase } from 'lib/supabase';
import { Dispatch, SetStateAction } from 'react';
import type { Document, Category, GetDocsOptions } from 'types/Backoffice';
import { CampusGroupsEvent, SupaPage, SupaSection } from 'types';
import type { ContactFormData } from 'types/Contact';
import { CAMPUS_GROUPS_RSS_URL } from 'utils/constants';
import { getEventEndTime, getEventStartTime } from 'utils/eventUtils';

/* ------------------------------ External APIs ------------------------------ */

const getText = (item: Element, tag: string) =>
  item.querySelector(tag)?.textContent ?? '';

/**
 * The feed publishes topic tags twice — as a comma-joined `<eventTopics>`
 * string and as repeated `<eventTopic>` children under
 * `<eventTopicsSeparated>`. Read the children: `getText` above is a
 * `querySelector`, so pointing it at `eventTopic` would silently return only
 * the first of seven tags, and splitting the CSV twin would break on any
 * topic name that ever contains a comma.
 */
const getTopics = (item: Element): string[] =>
  Array.from(item.querySelectorAll('eventTopicsSeparated > eventTopic'))
    .map((topic) => topic.textContent?.trim() ?? '')
    .filter(Boolean);

export const fetchEvents = async (
  setEventsStatus: (status: StatusType) => void,
): Promise<CampusGroupsEvent[]> => {
  try {
    const res = await fetch(CAMPUS_GROUPS_RSS_URL);
    if (!res.ok) {
      setEventsStatus('failed');
      return [];
    }

    const xml = await res.text();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const items = Array.from(doc.querySelectorAll('item'));

    const events: CampusGroupsEvent[] = items.map((item) => ({
      eventId: getText(item, 'eventId'),
      eventUid: getText(item, 'eventUid'),
      groupId: getText(item, 'groupId'),
      group: getText(item, 'group'),
      groupAcronym: getText(item, 'groupAcronym'),
      title: getText(item, 'title'),
      description: getText(item, 'description'),
      eventStartDateTime: getText(item, 'eventStartDateTime'),
      eventEndDateTime: getText(item, 'eventEndDateTime'),
      eventDate: getText(item, 'eventDate'),
      eventTime: getText(item, 'eventTime'),
      eventEndTime: getText(item, 'eventEndTime'),
      eventLocation: getText(item, 'eventLocation'),
      locationType: getText(item, 'locationType'),
      eventType: getText(item, 'eventType'),
      eventLink: getText(item, 'eventLink'),
      eventOriginalPhotoFullUrl: getText(item, 'eventOriginalPhotoFullUrl'),
      eventOriginalFlyerFullUrl: getText(item, 'eventOriginalFlyerFullUrl'),
      eventPhotoAltText: getText(item, 'eventPhotoAltText'),
      iCalLink: getText(item, 'iCalLink'),
      allDayEvent: getText(item, 'allDayEvent'),
      approvalStatus: getText(item, 'approvalStatus'),
      timeZoneId: getText(item, 'timeZoneId'),
      eventTopics: getTopics(item),
    }));

    setEventsStatus('success');
    return events;
  } catch {
    setEventsStatus('failed');
    return [];
  }
};

/**
 * Keeps every event that has not ended yet, soonest first.
 *
 * The cut is the end time, not the start: an event that is under way is the
 * most relevant thing on the page, and filtering on the start swapped it for
 * the following event the moment it began — so the site advertised the next
 * thing while the current one was still running.
 *
 * Events whose start and end are both unparseable are dropped, since nothing
 * downstream could place them on a calendar anyway.
 */
export const sortUpcomingEvents = (
  events: CampusGroupsEvent[],
): CampusGroupsEvent[] => {
  const now = Date.now();
  return events
    .filter((event) => {
      const endTime = getEventEndTime(event);
      return endTime !== null && now < endTime;
    })
    .sort((a, b) => (getEventStartTime(a) ?? 0) - (getEventStartTime(b) ?? 0));
};

export const fetchInstagramFeed = async (
  setInstagramResponseStatus: Dispatch<SetStateAction<StatusType>>,
  org: string,
) => {
  const data = await fetch(`/api/instagram?org=${org}`).then((res) => {
    if (!res.ok) {
      setInstagramResponseStatus('failed');
      return null;
    } else {
      setInstagramResponseStatus('success');
      return res.json();
    }
  });
  return await data;
};

export const fetchRequests = async () => {
  try {
    const data = await fetch('/api/notion');
    const requestFeed = await data.json();
    return requestFeed;
  } catch (error) {
    console.error('Error fetching data:', error);
  }
};

export const fetchJotform = async (id: any) => {
  try {
    const data = await fetch(`/api/jotform?id=${id}`);
    const dataFeed = await data.json();
    return dataFeed;
  } catch (error) {
    console.error('Error fetching jotform data:', error);
  }
};

export const postJotformFeedback = async (formData: ContactFormData) => {
  const res = await fetch('/api/jotformContact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(formData),
  });

  const data = await res.json().catch(() => ({}));

  if (res.status === 429) {
    throw new Error(
      data?.error || 'You have reached the maximum number of attempts.',
    );
  }

  if (!res.ok) {
    throw new Error(data?.error || 'Failed to submit form');
  }

  return data;
};
/* --------------------------- Meeting documents DB -------------------------- */

/**
 * Fetch meeting documents with optional filters.
 * Defaults to newest first (date desc). Public pages can call this safely (anon client + RLS select).
 */
export const getMeetingDocuments = async (
  opts: GetDocsOptions = {},
): Promise<Document[]> => {
  const {
    category,
    fy,
    isArchived,
    isDownloadAll,
    limit,
    order = 'desc',
  } = opts;

  let query = supabase
    .from('meeting_documents')
    .select('id, title, url, date, category, fy, is_archived, is_download_all')
    .order('date', { ascending: order === 'asc' });

  if (category) query = query.eq('category', category);
  if (fy !== undefined) {
    if (fy === null) query = query.is('fy', null);
    else query = query.eq('fy', fy);
  }
  if (typeof isArchived === 'boolean')
    query = query.eq('is_archived', isArchived);
  if (typeof isDownloadAll === 'boolean')
    query = query.eq('is_download_all', isDownloadAll);
  if (typeof limit === 'number') query = query.limit(limit);

  const { data, error } = await query;

  if (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to fetch meeting documents:', error);
    throw error; // Let caller handle it
  }

  return (data ?? []) as Document[];
};

export const getDownloadAllDoc = async (
  category: Category,
  opts?: { isArchived?: boolean },
): Promise<Document | null> => {
  const isArchived = opts?.isArchived ?? false;
  const { data, error } = await supabase
    .from('meeting_documents')
    .select('id, title, url, category, is_download_all, is_archived')
    .eq('category', category)
    .eq('is_download_all', true)
    .eq('is_archived', isArchived)
    .maybeSingle();

  if (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to fetch download all document:', error);
    throw error;
  }

  return data as Document | null;
};

/**
 * Board-document writes go through /api/bod/*, which check the signed-in user's
 * `boardDocuments:edit:*` policy and write with the server client. Never write from the browser
 * with the public client: it runs as `anon`, and RLS refuses anon writes to meeting_documents, as
 * it should. URL and date normalization happen once, on the server (utils/bod).
 *
 * Return values match the old direct-write versions so callers need no changes.
 */
const sendBodRequest = async <T>(
  path: 'create' | 'update' | 'archive' | 'delete',
  method: 'POST' | 'PATCH' | 'DELETE',
  body: unknown,
): Promise<T> => {
  const res = await fetch(`/api/bod/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      payload?.error ?? `Board document ${path} failed (${res.status})`,
    );
  }
  return payload as T;
};

export const createMeetingDocument = (doc: Omit<Document, 'id'>) =>
  sendBodRequest<Document>('create', 'POST', { doc });

export const updateMeetingDocument = (id: string, updates: Partial<Document>) =>
  sendBodRequest<Document>('update', 'PATCH', { id, updates });

export const archiveMeetingDocument = async (
  category: Category,
): Promise<Document[]> => {
  const { documents } = await sendBodRequest<{
    archived: number;
    documents: Document[];
  }>('archive', 'PATCH', { category });
  return documents;
};

export const deleteMeetingDocument = async (id: string): Promise<void> => {
  await sendBodRequest('delete', 'DELETE', { id });
};

/* ------------------------------ Pages & CMS ------------------------------ */

export const fetchPages = async (): Promise<SupaPage[]> => {
  const res = await fetch('/api/pages');
  return res.json();
};

export const fetchPageSections = async (slug: string): Promise<SupaPage> => {
  const res = await fetch(`/api/sections?slug=${encodeURIComponent(slug)}`);
  return res.json();
};

const insertOrUpsert = (data: Partial<SupaSection> | Partial<SupaSection>[]) =>
  fetch('/api/sections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

export const savePageSections = async (pageSection: Partial<SupaSection>[]) => {
  const res = await insertOrUpsert(pageSection);
  return res.json();
};
