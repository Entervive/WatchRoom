import { getYouTubeThumbnailUrl, isValidYouTubeId } from '../utils/youtube.ts';

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  author: string;
  duration: number;
  durationText: string;
  viewCountText: string;
  thumbnailUrl: string;
}

export function parseDurationText(rawText: string): number {
  const cleaned = rawText.trim();
  if (!cleaned || /live/i.test(cleaned)) {
    return 0;
  }
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isInteger(n) || n < 0)) {
    return 0;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function extractYtInitialData(html: string): unknown | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) {
      continue;
    }
    const jsonStart = html.indexOf('{', startIdx + marker.length);
    if (jsonStart === -1) {
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const slice = html.slice(jsonStart, i + 1);
          try {
            return JSON.parse(slice);
          } catch {
            return null;
          }
        }
      }
    }
  }
  return null;
}

interface RawVideoRenderer {
  videoId?: string;
  title?: { runs?: Array<{ text?: string }>; simpleText?: string };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  shortViewCountText?: { simpleText?: string };
}

export function extractSearchResults(
  ytInitialData: unknown,
  limit = 12,
): YouTubeSearchResult[] {
  if (!ytInitialData || typeof ytInitialData !== 'object') {
    return [];
  }

  const root = ytInitialData as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{ videoRenderer?: RawVideoRenderer }>;
              };
            }>;
          };
        };
      };
    };
  };

  const sections =
    root.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents ?? [];

  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();

  for (const section of sections) {
    const items = section.itemSectionRenderer?.contents ?? [];
    for (const item of items) {
      const vr = item.videoRenderer;
      if (!vr || typeof vr.videoId !== 'string' || !isValidYouTubeId(vr.videoId)) {
        continue;
      }
      if (seen.has(vr.videoId)) {
        continue;
      }
      seen.add(vr.videoId);

      const title =
        vr.title?.runs?.map((r) => r.text ?? '').join('').trim() ||
        vr.title?.simpleText?.trim() ||
        `YouTube Video (${vr.videoId})`;

      const author =
        vr.ownerText?.runs?.[0]?.text?.trim() ||
        vr.longBylineText?.runs?.[0]?.text?.trim() ||
        'YouTube';

      const durationText = vr.lengthText?.simpleText?.trim() || 'LIVE';
      const duration = parseDurationText(durationText);
      const viewCountText = vr.shortViewCountText?.simpleText?.trim() || '';

      results.push({
        videoId: vr.videoId,
        title,
        author,
        duration,
        durationText,
        viewCountText,
        thumbnailUrl: getYouTubeThumbnailUrl(vr.videoId),
      });

      if (results.length >= limit) {
        return results;
      }
    }
  }

  return results;
}
