import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import React, { useLayoutEffect, useRef } from 'react';
import { CoverVideoMode } from '../types/archive';
import { useResolvedMediaUrl } from '../utils/videoMedia';

gsap.registerPlugin(ScrollTrigger);

interface ScrollVideoProps {
  videoSrc?: string;
  mode?: CoverVideoMode;
  children?: React.ReactNode;
}

export default function ScrollVideo({
  videoSrc = '/videos/school-frame-by-frame.mp4',
  mode = 'scroll',
  children,
}: ScrollVideoProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { resolvedUrl } = useResolvedMediaUrl(videoSrc);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const video = videoRef.current;

    if (!section || !video || !resolvedUrl) return;

    if (mode === 'loop') {
      video.play().catch(() => {});
      return;
    }

    let ctx: gsap.Context | null = null;
    let targetTime = 0;
    let rafId: number | null = null;

    const applySeek = () => {
      rafId = null;
      if (!video.duration || Number.isNaN(video.duration)) return;

      const clamped = Math.max(0, Math.min(video.duration, targetTime));
      if (!video.seeking && Math.abs(video.currentTime - clamped) > 0.002) {
        video.currentTime = clamped;
      }
    };

    const scheduleSeek = (nextTime: number) => {
      targetTime = nextTime;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applySeek);
      }
    };

    const handleSeeked = () => {
      if (!video.duration || Number.isNaN(video.duration)) return;
      const clamped = Math.max(0, Math.min(video.duration, targetTime));
      if (Math.abs(video.currentTime - clamped) > 0.004) {
        video.currentTime = clamped;
      }
    };

    const setup = () => {
      if (ctx || !video.duration || Number.isNaN(video.duration)) return;

      video.pause();
      video.currentTime = 0;

      ctx = gsap.context(() => {
        ScrollTrigger.create({
          trigger: section,
          start: 'top top',
          end: () => `+=${window.innerHeight * 5}`,
          scrub: true,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            scheduleSeek(self.progress * video.duration);
          },
        });
      }, section);

      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    };

    video.addEventListener('seeked', handleSeeked);

    if (video.readyState >= 1) {
      setup();
    } else {
      video.addEventListener('loadedmetadata', setup);
    }

    return () => {
      video.removeEventListener('loadedmetadata', setup);
      video.removeEventListener('seeked', handleSeeked);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      ctx?.revert();
    };
  }, [resolvedUrl, mode]);

  return (
    <section
      ref={sectionRef}
      className="relative h-screen w-full overflow-hidden border-b border-[var(--border-hairline)] bg-black"
    >
      <video
        ref={videoRef}
        src={resolvedUrl || undefined}
        autoPlay={mode === 'loop'}
        loop={mode === 'loop'}
        muted
        playsInline
        preload="auto"
        controls={false}
        disablePictureInPicture
        className="absolute inset-0 h-full w-full object-cover"
      />

      {children && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25"
          />
          <div className="relative z-10 flex h-full w-full items-center">
            {children}
          </div>
        </>
      )}
    </section>
  );
}
