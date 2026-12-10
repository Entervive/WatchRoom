import { useState } from 'react';
import { Film } from 'lucide-react';
import { getYouTubeThumbnailUrl, isValidYouTubeId } from '../utils/youtube';

interface VideoThumbnailProps {
  videoId: string | null;
  title: string;
  className?: string;
}

export function VideoThumbnail({ videoId, title, className = '' }: VideoThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const validId = videoId && isValidYouTubeId(videoId) ? videoId : null;
  const src = validId ? getYouTubeThumbnailUrl(validId) : '';

  if (!validId || failed || !src) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#191E28] to-[#101319] text-[#64748B] ${className}`}
        aria-label={title}
      >
        <Film className="h-5 w-5 opacity-75" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#13161C] ${className}`}
    />
  );
}
