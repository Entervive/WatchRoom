import { useState, type FormEvent } from 'react';
import { Check, ListPlus, Play, Search, X } from 'lucide-react';
import { extractYouTubeVideoId } from '../utils/youtube';
import { VideoThumbnail } from './VideoThumbnail';

interface SearchResultItem {
  videoId: string;
  title: string;
  author: string;
  duration: number;
  durationText: string;
  viewCountText: string;
}

interface AddVideoBarProps {
  canControlPlayback: boolean;
  onAddVideo: (video: {
    videoId: string;
    title: string;
    author: string;
    duration?: number;
    playNow?: boolean;
  }) => void;
}

export function AddVideoBar({ canControlPlayback, onAddVideo }: AddVideoBarProps) {
  const [queryInput, setQueryInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoadingUrl, setIsLoadingUrl] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [queuedIds, setQueuedIds] = useState<Record<string, boolean>>({});

  const detectedVideoId = extractYouTubeVideoId(queryInput);
  const isDirectLink = detectedVideoId !== null;

  const resolveAndSubmitUrl = async (videoId: string, playNow: boolean) => {
    setError(null);
    setIsLoadingUrl(true);

    try {
      const response = await fetch(`/api/video-info?videoId=${encodeURIComponent(videoId)}`);
      if (response.ok) {
        const data = (await response.json()) as {
          videoId: string;
          title: string;
          author: string;
          duration?: number;
        };
        onAddVideo({
          videoId: data.videoId,
          title: data.title,
          author: data.author,
          duration: data.duration,
          playNow,
        });
      } else {
        onAddVideo({
          videoId,
          title: `YouTube Video (${videoId})`,
          author: 'YouTube',
          playNow,
        });
      }
      setQueryInput('');
    } catch {
      onAddVideo({
        videoId,
        title: `YouTube Video (${videoId})`,
        author: 'YouTube',
        playNow,
      });
      setQueryInput('');
    } finally {
      setIsLoadingUrl(false);
    }
  };

  const runSearch = async (rawQuery: string) => {
    const cleaned = rawQuery.trim();
    if (!cleaned) {
      setError('Enter a search term or paste a YouTube link.');
      return;
    }

    setError(null);
    setSearchError(null);
    setIsSearching(true);
    setActiveSearchQuery(cleaned);
    setSearchResults([]);

    try {
      const response = await fetch(
        `/api/youtube-search?q=${encodeURIComponent(cleaned)}`,
      );
      const data = (await response.json()) as {
        results?: SearchResultItem[];
        error?: string;
      };

      if (!response.ok) {
        setSearchError(data.error || 'Could not complete YouTube search.');
        return;
      }

      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setSearchError('Could not reach YouTube search right now.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (detectedVideoId) {
      void resolveAndSubmitUrl(detectedVideoId, false);
      return;
    }
    void runSearch(queryInput);
  };

  const handleCloseResults = () => {
    setActiveSearchQuery(null);
    setSearchResults([]);
    setSearchError(null);
  };

  const handleQueueResult = (item: SearchResultItem) => {
    onAddVideo({
      videoId: item.videoId,
      title: item.title,
      author: item.author,
      duration: item.duration,
      playNow: false,
    });
    setQueuedIds((prev) => ({ ...prev, [item.videoId]: true }));
    window.setTimeout(() => {
      setQueuedIds((prev) => ({ ...prev, [item.videoId]: false }));
    }, 1800);
  };

  const handlePlayResult = (item: SearchResultItem) => {
    onAddVideo({
      videoId: item.videoId,
      title: item.title,
      author: item.author,
      duration: item.duration,
      playNow: true,
    });
    handleCloseResults();
  };

  const showResultsPanel =
    isSearching || activeSearchQuery !== null || searchError !== null;

  return (
    <div className="space-y-3">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1 min-w-0">
          <label htmlFor="youtube-url-input" className="sr-only">
            Search YouTube or paste video URL
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
            aria-hidden="true"
          />
          <input
            id="youtube-url-input"
            type="text"
            value={queryInput}
            onChange={(e) => {
              setQueryInput(e.target.value);
              if (error) {
                setError(null);
              }
            }}
            placeholder="Search YouTube or paste a video link..."
            className="h-10 w-full rounded-lg border border-[#242933] bg-[#13161C] pl-10 pr-9 text-sm text-[#F1F5F9] placeholder-[#6B7280] transition-colors focus:border-[#E11D48] focus:outline-none"
          />
          {queryInput && (
            <button
              type="button"
              onClick={() => {
                setQueryInput('');
                setError(null);
              }}
              aria-label="Clear search input"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#9BA3B0] hover:bg-[#1E232E] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirectLink ? (
            <>
              <button
                type="submit"
                disabled={isLoadingUrl}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#2A303C] bg-[#191D25] px-4 text-sm font-medium text-[#F1F5F9] transition-colors hover:bg-[#222834] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ListPlus className="h-4 w-4 text-[#9BA3B0]" aria-hidden="true" />
                <span>{isLoadingUrl ? 'Adding...' : 'Add to Queue'}</span>
              </button>

              <button
                type="button"
                disabled={isLoadingUrl || !canControlPlayback}
                onClick={() => void resolveAndSubmitUrl(detectedVideoId, true)}
                title={
                  canControlPlayback
                    ? 'Load and play immediately for everyone'
                    : 'Host-only playback lock is active'
                }
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#E11D48] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Play Now</span>
              </button>
            </>
          ) : (
            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#E11D48] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] disabled:opacity-55 whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isSearching ? 'Searching...' : 'Search YouTube'}</span>
            </button>
          )}
        </div>
      </form>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#FB7185]">
          {error}
        </p>
      )}

      {/* Collapsible YouTube Search Results Drawer */}
      {showResultsPanel && (
        <section
          aria-label="YouTube search results"
          data-testid="search-results-panel"
          className="rounded-xl border border-[#222731] bg-[#13161C] p-3.5"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-xs text-[#9BA3B0]">
              <span className="truncate font-semibold text-[#F1F5F9]">
                {isSearching
                  ? `Searching YouTube for "${activeSearchQuery}"...`
                  : `Results for "${activeSearchQuery}"`}
              </span>
              {!isSearching && !searchError && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums shrink-0">
                    {searchResults.length}{' '}
                    {searchResults.length === 1 ? 'video' : 'videos'}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleCloseResults}
              aria-label="Close search results"
              className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-[#9BA3B0] transition-colors hover:bg-[#1E232E] hover:text-white shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>

          {isSearching ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-lg border border-[#1E232C] bg-[#0F1217]"
                >
                  <div className="aspect-video w-full bg-[#191D25]" />
                  <div className="space-y-2 p-3">
                    <div className="h-3.5 w-4/5 rounded bg-[#1E232E]" />
                    <div className="h-3 w-1/2 rounded bg-[#191D25]" />
                  </div>
                </div>
              ))}
            </div>
          ) : searchError ? (
            <div className="rounded-lg border border-[#222731] bg-[#0F1217] px-4 py-6 text-center">
              <p className="text-sm font-medium text-[#FB7185]">{searchError}</p>
              <p className="mt-1 text-xs text-[#9BA3B0]">
                Try another search term or paste a direct YouTube link above.
              </p>
            </div>
          ) : searchResults.length === 0 ? (
            <div className="rounded-lg border border-[#222731] bg-[#0F1217] px-4 py-6 text-center">
              <p className="text-sm font-medium text-[#E2E8F0]">No matching videos found</p>
              <p className="mt-1 text-xs text-[#9BA3B0]">
                Try different keywords or paste a YouTube video URL directly.
              </p>
            </div>
          ) : (
            <div className="grid max-h-[380px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-4">
              {searchResults.map((item) => {
                const wasQueued = Boolean(queuedIds[item.videoId]);
                return (
                  <div
                    key={item.videoId}
                    data-testid="search-result-card"
                    className="flex flex-col overflow-hidden rounded-lg border border-[#222731] bg-[#0F1217]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden border-b border-[#1E232C]">
                      <VideoThumbnail
                        videoId={item.videoId}
                        title={item.title}
                        className="h-full w-full"
                      />
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-3">
                      <div>
                        <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-[#F1F5F9]">
                          {item.title}
                        </h3>
                        <p className="mt-1 truncate text-[11px] text-[#9BA3B0]">
                          {item.author} ·{' '}
                          <span className="font-mono tabular-nums">
                            {item.durationText}
                          </span>
                        </p>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!canControlPlayback}
                          onClick={() => handlePlayResult(item)}
                          aria-label={`Play "${item.title}" now`}
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#E11D48] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                        >
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                          <span>Play</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQueueResult(item)}
                          aria-label={`Queue "${item.title}"`}
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#262C37] bg-[#191D25] px-2.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:bg-[#222834] whitespace-nowrap"
                        >
                          {wasQueued ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                              <span>Queued</span>
                            </>
                          ) : (
                            <>
                              <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Queue</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
