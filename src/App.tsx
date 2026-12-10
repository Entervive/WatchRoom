import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { AddVideoBar } from './components/AddVideoBar';
import { RoomModal } from './components/RoomModal';
import { RoomSidebar } from './components/RoomSidebar';
import { YouTubeStage } from './components/YouTubeStage';
import { useWatchRoom } from './hooks/useWatchRoom';

export default function App() {
  const room = useWatchRoom();
  const [theaterMode, setTheaterMode] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleCopyInvite = async () => {
    const inviteUrl = new URL(window.location.href);
    inviteUrl.searchParams.set('room', room.roomId);
    try {
      await navigator.clipboard.writeText(inviteUrl.toString());
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      window.history.replaceState({}, '', inviteUrl.toString());
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    }
  };

  const focusSearchInput = () => {
    const input = document.getElementById('youtube-url-input');
    input?.focus();
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F1F5F9]">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-[#1E232C] bg-[#0F1217]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            WatchRoom
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Workspace navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9BA3B0]"
          >
            <button
              type="button"
              onClick={focusSearchInput}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Search Video
            </button>
            <button
              type="button"
              onClick={() => setRoomModalOpen(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Switch Room
            </button>
            <button
              type="button"
              onClick={room.requestResync}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Resync Clock
            </button>
            <button
              type="button"
              onClick={() => setTheaterMode((prev) => !prev)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {theaterMode ? 'Standard View' : 'Theater View'}
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#E11D48] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#BE123C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] whitespace-nowrap shrink-0"
            >
              {copiedInvite ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Invite Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Invite</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Theater Workspace */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {/* Room Context Bar & YouTube Search / Link Bar */}
        <div className="mb-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9BA3B0]">
              <button
                type="button"
                onClick={() => setRoomModalOpen(true)}
                data-testid="active-room-label"
                className="font-mono text-sm font-semibold text-white hover:text-[#FDA4AF] transition-colors"
              >
                #{room.roomId}
              </button>
              <button
                type="button"
                onClick={() => setRoomModalOpen(true)}
                className="md:hidden text-xs font-medium text-[#FDA4AF] hover:text-white transition-colors"
              >
                Switch
              </button>
              <span aria-hidden="true">·</span>
              <span data-testid="viewer-count-label" className="tabular-nums">
                {room.participants.length}{' '}
                {room.participants.length === 1 ? 'viewer' : 'viewers'}
              </span>
              <span aria-hidden="true">·</span>
              <span data-testid="sync-connection-label">
                {room.connectionState === 'connected'
                  ? 'Live sync active'
                  : room.connectionState === 'reconnecting'
                    ? 'Reconnecting...'
                    : 'Connecting...'}
              </span>
            </div>

            {room.notice && (
              <div
                role="status"
                className="flex items-center gap-3 text-xs font-medium text-[#FBBF24]"
              >
                <span>{room.notice}</span>
                <button
                  type="button"
                  onClick={room.clearNotice}
                  className="text-[#9BA3B0] hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          <AddVideoBar
            canControlPlayback={room.canControlPlayback}
            onAddVideo={room.addToQueue}
          />
        </div>

        {/* Theater Split Layout */}
        <div
          className={`grid grid-cols-1 gap-5 ${
            theaterMode ? 'lg:grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_360px]'
          }`}
        >
          <div className="min-w-0">
            <YouTubeStage
              playback={room.playback}
              clockOffsetMs={room.clockOffsetMs}
              canControlPlayback={room.canControlPlayback}
              hostLock={room.hostLock}
              hasQueueNext={room.queue.length > 0}
              theaterMode={theaterMode}
              reactions={room.reactions}
              onPlayAt={room.playAt}
              onPauseAt={room.pauseAt}
              onSeekTo={room.seekTo}
              onRateChange={room.setPlaybackRate}
              onDurationDetected={room.reportDuration}
              onPlayNext={room.playNext}
              onToggleTheater={() => setTheaterMode((prev) => !prev)}
              onResync={room.requestResync}
              onSendReaction={room.sendReaction}
            />
          </div>

          {!theaterMode && (
            <div className="min-w-0">
              <RoomSidebar
                youId={room.youId}
                displayName={room.displayName}
                isHost={room.isHost}
                hostLock={room.hostLock}
                canControlPlayback={room.canControlPlayback}
                queue={room.queue}
                messages={room.messages}
                participants={room.participants}
                onPlayQueueItem={room.playQueueItem}
                onRemoveQueueItem={room.removeFromQueue}
                onClearQueue={room.clearQueue}
                onSendChat={room.sendChat}
                onRenameSelf={room.renameSelf}
                onToggleHostLock={room.toggleHostLock}
                onTransferHost={room.transferHost}
              />
            </div>
          )}
        </div>
      </main>

      {roomModalOpen && (
        <RoomModal
          currentRoomId={room.roomId}
          onSwitchRoom={room.switchRoom}
          onClose={() => setRoomModalOpen(false)}
        />
      )}
    </div>
  );
}
