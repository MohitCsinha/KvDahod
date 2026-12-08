import { Camera, Film, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isVideoMedia, Photograph } from '../types/archive';

interface ArchivalMediaProps {
  photo: Photograph;
  mode?: 'thumbnail' | 'player';
  naturalAspect?: boolean;
  imgLoading?: 'lazy' | 'eager';
  className?: string;
  imgClassName?: string;
}

export function ArchivalMedia({
  photo,
  mode = 'thumbnail',
  naturalAspect = false,
  imgLoading = 'lazy',
  className = '',
  imgClassName = '',
}: ArchivalMediaProps) {
  const [failed, setFailed] = useState(false);
  const isVideo = isVideoMedia(photo);

  useEffect(() => {
    setFailed(false);
  }, [photo.imageUrl, photo.id]);

  const fallbackAspectClass = naturalAspect
    ? photo.aspectRatio === '3:4'
      ? 'aspect-[3/4]'
      : photo.aspectRatio === '16:9'
      ? 'aspect-[16/9]'
      : 'aspect-[4/3]'
    : 'h-full';

  if (photo.imageUrl && !failed) {
    if (isVideo) {
      if (mode === 'player') {
        return (
          <video
            src={photo.imageUrl}
            controls
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
            className={`h-full w-full bg-black object-contain ${imgClassName}`}
          />
        );
      }

      return (
        <div
          className={`relative w-full overflow-hidden bg-black ${
            naturalAspect ? fallbackAspectClass : 'h-full'
          }`}
        >
          <video
            src={photo.imageUrl}
            muted
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover ${imgClassName}`}
          />
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 rounded-sm bg-black/75 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[#D4A359] uppercase backdrop-blur-sm">
            <Play className="h-3 w-3 fill-current" />
            <span>Video</span>
          </div>
        </div>
      );
    }

    return (
      <img
        src={photo.imageUrl}
        alt={`${photo.title} — ${photo.caption}`}
        loading={imgLoading}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`block w-full object-cover ${
          naturalAspect ? 'h-auto min-h-[200px]' : 'h-full'
        } ${imgClassName}`}
      />
    );
  }

  return (
    <div
      className={`flex w-full flex-col items-center justify-center bg-[#141210] p-6 text-center ${fallbackAspectClass} ${className}`}
    >
      {isVideo ? (
        <Film className="mb-3 h-7 w-7 text-[#D4A359]/70" strokeWidth={1.5} />
      ) : (
        <Camera className="mb-3 h-7 w-7 text-[#D4A359]/70" strokeWidth={1.5} />
      )}
      <p className="font-serif text-lg text-[#F4EFE6]">{photo.title}</p>
      <p className="mt-1 font-mono text-xs text-[#A89F91] tabular-nums">
        {photo.accessionNo}
      </p>
    </div>
  );
}

