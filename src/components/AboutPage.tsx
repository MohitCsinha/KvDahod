import { ArrowRight, ArrowUpRight, Instagram } from 'lucide-react';
import { PageRoute } from '../types/archive';
import {
  ALL_INSTAGRAM_CONTRIBUTORS,
  KV_DAHOD_INSTAGRAM,
} from './KeyHighlightsSection';

interface AboutPageProps {
  onNavigate: (page: PageRoute) => void;
}

const CONTRIBUTORS = [
  {
    name: 'KV Dahod Photography Club',
    role: 'Primary Field Documentation',
    detail: 'Student camera volunteers across Classes IX–XII capturing rehearsals, sports heats, and everyday campus light.',
  },
  {
    name: 'Cultural & Editorial Faculty',
    role: 'Curatorial Review & Approval',
    detail: 'Faculty advisors overseeing archival dignity, event verification, and student privacy prior to publication.',
  },
  {
    name: 'Alumni Visual Archivists',
    role: 'Digitization & Monograph Curation',
    detail: 'Former students organizing negatives, contact sheets, and metadata so each cohort remains discoverable.',
  },
];

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12 lg:py-20">
        {/* Header */}
        <div className="max-w-3xl border-b border-[var(--border-hairline)] pb-10">
          <p className="text-xs font-medium tracking-[0.2em] text-[var(--accent-gold)] uppercase">
            About the Archive
          </p>
          <h1 className="mt-3 font-serif text-4xl font-medium text-[var(--text-primary)] sm:text-5xl">
            The Story Behind KV DAHOD — BEYOND THE POSTS
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[var(--text-secondary)]">
            An independent archival initiative dedicated to preserving the visual
            history of Kendriya Vidyalaya Dahod beyond brief social media feeds.
          </p>
        </div>

        {/* Asymmetric Reading Grid */}
        <div className="mt-12 grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="space-y-6 text-base leading-[1.85] text-[var(--text-primary)]/90 lg:col-span-7 lg:max-w-2xl">
            <p className="first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:font-serif first-letter:text-5xl first-letter:font-semibold first-letter:leading-none first-letter:text-[var(--accent-gold)]">
              During every annual function, sports meet, and science exhibition at
              Kendriya Vidyalaya Dahod, hundreds of quiet, deeply human moments are
              photographed—and then quietly forgotten inside memory cards once five or
              six highlight images are posted to Instagram.
            </p>
            <p>
              KV DAHOD — BEYOND THE POSTS was established to give those unseen
              frames permanence. Instead of optimizing for likes or quick scrolls,
              this archive treats school photography as documentary history: every
              plate carries an accession number, event context, photographer
              attribution, and thoughtful framing.
            </p>
            <p>
              Because a school campus is a shared space built on trust, this is not
              an open public dump. Every frame undergoes curatorial approval before
              entering the gallery, and download permissions are set individually to
              respect student and contributor privacy.
            </p>

            <blockquote className="border-y border-[var(--border-hairline)] py-7 font-serif text-2xl italic leading-relaxed text-[var(--text-primary)]">
              “The photographs that matter most five years after graduation are
              rarely the posed stage announcements—they are the glances in the wings
              and the light across the courtyard.”
            </blockquote>
          </div>

          <aside className="space-y-8 lg:col-span-5">
            <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
              <p className="text-xs font-medium tracking-[0.18em] text-[var(--accent-gold)] uppercase">
                Archival Principles
              </p>

              <dl className="mt-6 space-y-6 divide-y divide-[var(--border-hairline)]">
                <div className="pt-1">
                  <dt className="font-serif text-xl font-medium text-[var(--text-primary)]">
                    01. Curator Approval Gate
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Unapproved or draft photographs remain strictly hidden from public
                    views until reviewed by archive coordinators.
                  </dd>
                </div>

                <div className="pt-5">
                  <dt className="font-serif text-xl font-medium text-[var(--text-primary)]">
                    02. Per-Photo Download Rights
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Each frame clearly indicates whether high-resolution download is
                    permitted or view-only for privacy protection.
                  </dd>
                </div>

                <div className="pt-5">
                  <dt className="font-serif text-xl font-medium text-[var(--text-primary)]">
                    03. Respectful Correction & Removal
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Students, parents, or faculty can request caption fixes or prompt
                    photograph removal at any time without friction.
                  </dd>
                </div>
              </dl>

              <div className="mt-7 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--accent-gold)] transition-colors hover:text-[#E2B46A]"
                >
                  <span>Submit a Correction or Removal Request</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Credits & Acknowledgements */}
        <section className="mt-20 border-t border-[var(--border-hairline)] pt-14">
          <p className="text-xs font-medium tracking-[0.2em] text-[var(--accent-gold)] uppercase">
            Credits & Acknowledgements
          </p>
          <h2 className="mt-2 font-serif text-3xl font-medium text-[var(--text-primary)]">
            Custodians of the Archive
          </h2>

          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
            {CONTRIBUTORS.map((item) => (
              <div
                key={item.name}
                className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
              >
                <p className="text-xs text-[var(--accent-gold)]">{item.role}</p>
                <h3 className="mt-2 font-serif text-2xl font-medium text-[var(--text-primary)]">
                  {item.name}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>

          {/* Instagram Page Admin & Annual Day Contributors */}
          <div className="mt-10 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
              <div>
                <p className="font-mono text-[11px] tracking-[0.18em] text-[var(--accent-gold)] uppercase">
                  Instagram Community · @{KV_DAHOD_INSTAGRAM.handle}
                </p>
                <h3 className="mt-1.5 font-serif text-2xl font-medium text-[var(--text-primary)]">
                  Archive Photographers &amp; Page Admin
                </h3>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  The{' '}
                  <a
                    href={KV_DAHOD_INSTAGRAM.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[var(--accent-gold)] underline-offset-4 hover:underline"
                  >
                    @{KV_DAHOD_INSTAGRAM.handle}
                  </a>{' '}
                  Instagram page is administered by{' '}
                  <a
                    href={`https://www.instagram.com/${KV_DAHOD_INSTAGRAM.adminHandle}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[var(--accent-gold)] underline-offset-4 hover:underline"
                  >
                    @{KV_DAHOD_INSTAGRAM.adminHandle}
                  </a>
                  .
                </p>
              </div>

              <a
                href={KV_DAHOD_INSTAGRAM.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-sm border border-[var(--border-hairline)] px-4 py-2 font-mono text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)]"
              >
                <Instagram className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                <span>@{KV_DAHOD_INSTAGRAM.handle}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ALL_INSTAGRAM_CONTRIBUTORS.map((person) => (
                <a
                  key={person.handle}
                  href={person.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-3 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 transition-colors hover:border-[var(--accent-gold)]"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-gold)]">
                      <Instagram className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" />
                      <span>@{person.handle}</span>
                    </p>
                    <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                      {person.role}
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-colors group-hover:text-[var(--accent-gold)]" />
                </a>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
