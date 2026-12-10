import { useState, type FormEvent } from 'react';
import { Shuffle, X } from 'lucide-react';
import { sanitizeRoomId } from '../utils/youtube';

interface RoomModalProps {
  currentRoomId: string;
  onSwitchRoom: (nextRoomId: string) => void;
  onClose: () => void;
}

export function RoomModal({ currentRoomId, onSwitchRoom, onClose }: RoomModalProps) {
  const [roomInput, setRoomInput] = useState(currentRoomId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeRoomId(roomInput);
    onSwitchRoom(cleaned);
    onClose();
  };

  const handleCreateRandom = () => {
    const code = `room-${Math.random().toString(36).slice(2, 7)}`;
    onSwitchRoom(code);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-room-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-xl border border-[#262C37] bg-[#13161C] p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="switch-room-title" className="text-lg font-semibold text-white">
            Switch or Create Room
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room dialog"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9BA3B0] transition-colors hover:bg-[#1E232E] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-1.5 text-sm text-[#9BA3B0]">
          Enter a room slug to join friends, or generate a fresh private room link.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="room-slug-input"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Room Slug
            </label>
            <input
              id="room-slug-input"
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="e.g. friday-cinema"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#262C37] bg-[#0B0D10] px-3 font-mono text-sm text-white placeholder-[#6B7280] focus:border-[#E11D48] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleCreateRandom}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#262C37] bg-[#191D25] px-4 text-sm font-medium text-[#E2E8F0] transition-colors hover:bg-[#222834] whitespace-nowrap shrink-0"
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              <span>New Random Room</span>
            </button>

            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#E11D48] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#BE123C] whitespace-nowrap shrink-0"
            >
              Join Room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
