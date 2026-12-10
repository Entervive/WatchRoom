import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Crown, Lock, Play, Send, Trash2, Unlock, UserCheck } from 'lucide-react';
import type { ChatMessage, Participant, QueueItem } from '../shared/types';
import { formatTimestamp } from '../utils/syncMath';
import { VideoThumbnail } from './VideoThumbnail';

type SidebarTab = 'queue' | 'chat' | 'viewers';

interface RoomSidebarProps {
  youId: string;
  displayName: string;
  isHost: boolean;
  hostLock: boolean;
  canControlPlayback: boolean;
  queue: QueueItem[];
  messages: ChatMessage[];
  participants: Participant[];
  onPlayQueueItem: (itemId: string) => void;
  onRemoveQueueItem: (itemId: string) => void;
  onClearQueue: () => void;
  onSendChat: (text: string) => void;
  onRenameSelf: (name: string) => void;
  onToggleHostLock: (locked: boolean) => void;
  onTransferHost: (targetId: string) => void;
}

export function RoomSidebar({
  youId,
  displayName,
  isHost,
  hostLock,
  canControlPlayback,
  queue,
  messages,
  participants,
  onPlayQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onSendChat,
  onRenameSelf,
  onToggleHostLock,
  onTransferHost,
}: RoomSidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>('queue');
  const [chatInput, setChatInput] = useState('');
  const [nameInput, setNameInput] = useState(displayName);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const prevMessageCountRef = useRef(messages.length);

  useEffect(() => {
    setNameInput(displayName);
  }, [displayName]);

  useEffect(() => {
    if (activeTab === 'chat') {
      setUnreadChatCount(0);
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    } else if (messages.length > prevMessageCountRef.current) {
      const added = messages.slice(prevMessageCountRef.current);
      const chatAdded = added.filter((m) => m.kind === 'chat').length;
      if (chatAdded > 0) {
        setUnreadChatCount((c) => c + chatAdded);
      }
    }
    prevMessageCountRef.current = messages.length;
  }, [messages, activeTab]);

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) {
      return;
    }
    onSendChat(trimmed);
    setChatInput('');
  };

  const handleNameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (nameInput.trim()) {
      onRenameSelf(nameInput);
    }
  };

  return (
    <aside
      aria-label="Room queue, chat, and viewers"
      className="flex h-[540px] lg:h-[calc(100vh-12rem)] min-h-[460px] flex-col overflow-hidden rounded-xl border border-[#222731] bg-[#13161C]"
    >
      {/* Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label="Room panels"
        className="grid grid-cols-3 gap-1 border-b border-[#222731] bg-[#0F1217] p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'queue'}
          onClick={() => setActiveTab('queue')}
          className={`h-9 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'queue'
              ? 'bg-[#1E232E] text-white'
              : 'text-[#9BA3B0] hover:text-white'
          }`}
        >
          Queue ({queue.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          onClick={() => {
            setActiveTab('chat');
            setUnreadChatCount(0);
          }}
          className={`h-9 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'chat'
              ? 'bg-[#1E232E] text-white'
              : 'text-[#9BA3B0] hover:text-white'
          }`}
        >
          Chat{unreadChatCount > 0 ? ` (${unreadChatCount})` : ''}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'viewers'}
          onClick={() => setActiveTab('viewers')}
          className={`h-9 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'viewers'
              ? 'bg-[#1E232E] text-white'
              : 'text-[#9BA3B0] hover:text-white'
          }`}
        >
          Viewers ({participants.length})
        </button>
      </div>

      {/* Queue Panel */}
      {activeTab === 'queue' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[#1E232C] px-4 py-2.5">
            <span className="text-xs font-medium text-[#9BA3B0]">
              Up Next · {queue.length} {queue.length === 1 ? 'video' : 'videos'}
            </span>
            {queue.length > 0 && canControlPlayback && (
              <button
                type="button"
                onClick={onClearQueue}
                className="text-xs font-medium text-[#9BA3B0] transition-colors hover:text-[#FB7185]"
              >
                Clear queue
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
            {queue.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
                <p className="text-sm font-semibold text-[#E2E8F0]">Queue is empty</p>
                <p className="mt-1 text-xs leading-relaxed text-[#9BA3B0]">
                  Search YouTube or paste a video link above to line up the next video.
                </p>
              </div>
            ) : (
              queue.map((item, idx) => (
                <div
                  key={item.id}
                  data-testid="queue-item"
                  className="group flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-[#181C24]"
                >
                  <span className="mt-4 w-4 shrink-0 font-mono text-xs text-[#6B7280] tabular-nums">
                    {idx + 1}
                  </span>

                  <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md border border-[#242933]">
                    <VideoThumbnail
                      videoId={item.videoId}
                      title={item.title}
                      className="h-full w-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#F1F5F9]">
                      {item.title}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-[#9BA3B0]">
                      {item.author}
                      {item.duration > 0 && (
                        <>
                          {' · '}
                          <span className="font-mono tabular-nums">
                            {formatTimestamp(item.duration)}
                          </span>
                        </>
                      )}
                    </p>
                    <p className="truncate text-[10px] text-[#6B7280]">
                      Added by {item.addedBy}
                    </p>
                  </div>

                  {canControlPlayback && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onPlayQueueItem(item.id)}
                        aria-label={`Play "${item.title}" now`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#CBD5E1] transition-colors hover:bg-[#252B37] hover:text-white"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveQueueItem(item.id)}
                        aria-label={`Remove "${item.title}" from queue`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#9BA3B0] transition-colors hover:bg-[#252B37] hover:text-[#FB7185]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Chat Panel */}
      {activeTab === 'chat' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          <div
            ref={chatScrollRef}
            data-testid="chat-messages"
            className="flex-1 space-y-2.5 overflow-y-auto p-3.5"
          >
            {messages.map((msg) => {
              if (msg.kind === 'system') {
                return (
                  <p
                    key={msg.id}
                    className="py-0.5 text-xs leading-relaxed text-[#7E8796]"
                  >
                    {msg.text}
                  </p>
                );
              }
              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div key={msg.id} className="text-sm leading-snug">
                  <div className="flex items-baseline gap-2">
                    <span
                      style={{ color: msg.senderColor }}
                      className="text-xs font-semibold"
                    >
                      {msg.senderName}
                    </span>
                    <span className="font-mono text-[10px] text-[#6B7280] tabular-nums">
                      {timeStr}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[13px] text-[#E2E8F0]">
                    {msg.text}
                  </p>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleChatSubmit}
            className="flex items-center gap-2 border-t border-[#222731] bg-[#0F1217] p-2.5"
          >
            <label htmlFor="room-chat-input" className="sr-only">
              Send a chat message
            </label>
            <input
              id="room-chat-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={400}
              placeholder="Message the watch room..."
              className="h-10 flex-1 rounded-lg border border-[#242933] bg-[#13161C] px-3 text-sm text-[#F1F5F9] placeholder-[#6B7280] focus:border-[#E11D48] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E11D48] text-white transition-colors hover:bg-[#BE123C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}

      {/* Viewers Panel */}
      {activeTab === 'viewers' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          {/* Display Name Editor */}
          <form
            onSubmit={handleNameSubmit}
            className="border-b border-[#1E232C] p-3.5"
          >
            <label
              htmlFor="display-name-input"
              className="block text-xs font-medium text-[#9BA3B0]"
            >
              Your Display Name
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="display-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={28}
                className="h-9 flex-1 rounded-lg border border-[#242933] bg-[#0F1217] px-3 text-sm text-[#F1F5F9] focus:border-[#E11D48] focus:outline-none"
              />
              <button
                type="submit"
                className="h-9 rounded-lg border border-[#2A303C] bg-[#191D25] px-3 text-xs font-semibold text-[#F1F5F9] transition-colors hover:bg-[#222834] whitespace-nowrap shrink-0"
              >
                Save Name
              </button>
            </div>
          </form>

          {/* Host Controls */}
          {isHost && (
            <div className="flex items-center justify-between border-b border-[#1E232C] px-3.5 py-2.5">
              <div className="min-w-0 pr-2">
                <p className="text-xs font-semibold text-[#F1F5F9]">
                  Host-Only Controls
                </p>
                <p className="text-[11px] text-[#9BA3B0]">
                  Restrict play, pause, and skip to you
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hostLock}
                aria-label="Toggle host-only playback controls"
                onClick={() => onToggleHostLock(!hostLock)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  hostLock
                    ? 'border-[#E11D48]/50 bg-[#E11D48]/15 text-[#FDA4AF]'
                    : 'border-[#2A303C] bg-[#191D25] text-[#CBD5E1] hover:bg-[#222834]'
                }`}
              >
                {hostLock ? (
                  <>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Locked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Shared</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Participant List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
            {participants.map((person) => {
              const isSelf = person.id === youId;
              const initials = person.name
                .split(' ')
                .map((part) => part[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={person.id}
                  data-testid="participant-row"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      style={{ backgroundColor: person.color }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                      aria-hidden="true"
                    >
                      {initials || 'V'}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F1F5F9]">
                        {person.name}
                      </p>
                      <p className="text-[11px] text-[#9BA3B0]">
                        {person.isHost ? 'Host' : 'Viewer'}
                        {isSelf ? ' · You' : ''}
                      </p>
                    </div>
                  </div>

                  {person.isHost ? (
                    <Crown
                      className="h-4 w-4 shrink-0 text-[#FBBF24]"
                      aria-label="Room host"
                    />
                  ) : isHost ? (
                    <button
                      type="button"
                      onClick={() => onTransferHost(person.id)}
                      aria-label={`Make ${person.name} host`}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#262C37] bg-[#191D25] px-2.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:bg-[#222834] whitespace-nowrap shrink-0"
                    >
                      <UserCheck className="h-3 w-3" aria-hidden="true" />
                      <span>Make Host</span>
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
