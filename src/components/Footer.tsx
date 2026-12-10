import { useArchive } from '../context/ArchiveContext';
import { PageRoute } from '../types/archive';

interface FooterProps {
  onNavigate: (page: PageRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { archiveOpenCount } = useArchive();

  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="font-serif text-xl font-medium tracking-[0.04em] text-[var(--text-primary)]">
              KV DAHOD
            </p>
            <p className="mt-1.5 font-mono text-[10px] tracking-[0.2em] text-[var(--text-secondary)] uppercase">
              BEYOND THE POSTS · DIGITAL PHOTOGRAPHY ARCHIVE
            </p>
            <p className="mt-4 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
              Preserving unposted school photographs, candid campus mornings, and
              shared memories of Kendriya Vidyalaya Dahod.
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="font-mono text-[10px] font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
              ARCHIVE
            </p>
            <ul className="mt-4 space-y-2.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('gallery')}
                  className="cursor-pointer transition-colors hover:text-[var(--text-primary)]"
                >
                  All Photographs
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('albums')}
                  className="cursor-pointer transition-colors hover:text-[var(--text-primary)]"
                >
                  Event Albums
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="cursor-pointer transition-colors hover:text-[var(--text-primary)]"
                >
                  About the Archive
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="cursor-pointer transition-colors hover:text-[var(--text-primary)]"
                >
                  Removal &amp; Corrections
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <p className="font-mono text-[10px] font-medium tracking-[0.2em] text-[var(--text-secondary)] uppercase">
              PERMISSIONS &amp; PRIVACY
            </p>
            <p className="mt-4 max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
              Only editorial-approved photographs are published. Downloads are enabled
              solely where photographer and institutional permissions apply.
            </p>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-6 font-mono text-[10px] tracking-[0.12em] text-[var(--text-secondary)] uppercase sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 KV DAHOD — BEYOND THE POSTS</p>
          <p className="tabular-nums">
            {archiveOpenCount.toLocaleString()} ARCHIVE OPENS · KENDRIYA VIDYALAYA DAHOD
          </p>
        </div>
      </div>
    </footer>
  );
}
