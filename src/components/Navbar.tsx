import { LogIn, LogOut, Menu, Moon, Shield, ShieldCheck, Sun, X } from 'lucide-react';
import { useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { PageRoute } from '../types/archive';

interface NavbarProps {
  activePage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const NAV_ITEMS: { id: PageRoute; label: string }[] = [
  { id: 'home', label: 'HOME' },
  { id: 'gallery', label: 'GALLERY' },
  { id: 'albums', label: 'ALBUMS' },
  { id: 'about', label: 'ABOUT' },
  { id: 'contact', label: 'CONTACT' },
];

export function Navbar({
  activePage,
  onNavigate,
  isDark,
  onToggleTheme,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { authReady, user, isAdmin, isAuthorizedViewer, signInWithGoogle, signOutUser } =
    useArchive();

  const handleSelect = (page: PageRoute) => {
    setMobileOpen(false);
    onNavigate(page);
  };

  return (
    <header className="relative z-40 bg-[var(--bg-canvas)]">
      {/* Top Announcement Strip */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-center">
        <p className="font-mono text-[11px] tracking-[0.04em] text-[var(--accent-gold)]">
          Annual Day 2026 &amp; Annual Sports Meet frames are now open for archival review.
        </p>
      </div>

      {/* Main Navigation Row */}
      <div className="border-b border-[var(--border-hairline)]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-6 py-4 lg:px-12">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="flex cursor-pointer items-baseline gap-3 whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-gold)]"
          >
            <span className="font-serif text-xl font-medium tracking-[0.04em] text-[var(--text-primary)] sm:text-2xl">
              KV DAHOD
            </span>
            <span className="hidden font-mono text-[10px] tracking-[0.2em] text-[var(--text-secondary)] uppercase sm:inline">
              BEYOND THE POSTS
            </span>
          </button>

          {/* Right-Aligned Nav Links + Viewer Auth + Theme Toggle */}
          <div className="hidden items-center gap-6 md:flex">
            <nav aria-label="Primary navigation" className="flex items-center gap-6">
              {NAV_ITEMS.map((item) => {
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative cursor-pointer whitespace-nowrap shrink-0 py-1 font-mono text-[11px] font-medium tracking-[0.16em] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-gold)] ${
                      isActive
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-0.5 h-[1.5px] bg-[var(--text-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              {authReady && !user && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-[var(--border-hairline)] px-3 font-mono text-[10px] tracking-[0.12em] text-[var(--text-secondary)] uppercase transition-colors duration-150 hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Viewer Sign In</span>
                </button>
              )}

              {authReady && user && (
                <div className="flex items-center gap-2 shrink-0">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleSelect('admin')}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-[#D4A359]/55 bg-[#D4A359]/12 px-2.5 font-mono text-[10px] font-semibold tracking-[0.12em] text-[#D4A359] uppercase transition-colors duration-150 hover:bg-[#D4A359] hover:text-[#0B0A09]"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>Admin</span>
                    </button>
                  )}
                  <span
                    title={user.email ?? 'Signed-in viewer'}
                    className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border px-2.5 font-mono text-[10px] tracking-[0.1em] uppercase ${
                      isAuthorizedViewer
                        ? 'border-[var(--accent-gold)]/40 text-[var(--accent-gold)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isAuthorizedViewer && <ShieldCheck className="h-3.5 w-3.5" />}
                    <span>{isAuthorizedViewer ? 'Authorized Viewer' : 'View Only'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    aria-label="Sign out viewer"
                    title="Sign out"
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-[var(--border-hairline)] px-2.5 font-mono text-[10px] tracking-[0.12em] text-[var(--text-secondary)] uppercase transition-colors duration-150 hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Sign Out</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Switch to light archival mode' : 'Switch to darkroom mode'}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)]"
              >
                {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light archival mode' : 'Switch to darkroom mode'}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex min-h-[44px] cursor-pointer items-center justify-between px-2 font-mono text-xs tracking-[0.16em] ${
                    isActive
                      ? 'text-[var(--accent-gold)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && <span>ACTIVE</span>}
                </button>
              );
            })}

            {authReady && (
              <div className="mt-2 border-t border-[var(--border-hairline)] pt-3">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void signInWithGoogle();
                    }}
                    className="flex min-h-[44px] w-full cursor-pointer items-center justify-between px-2 font-mono text-xs tracking-[0.14em] text-[var(--accent-gold)] uppercase"
                  >
                    <span>Viewer Sign In</span>
                    <LogIn className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="space-y-2 px-2 py-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleSelect('admin')}
                        className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-sm border border-[#D4A359]/50 bg-[#D4A359]/12 px-3 font-mono text-xs font-semibold tracking-[0.14em] text-[#D4A359] uppercase"
                      >
                        <span>Admin Portal</span>
                        <Shield className="h-4 w-4" />
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`font-mono text-[11px] uppercase ${
                            isAuthorizedViewer
                              ? 'text-[var(--accent-gold)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {isAuthorizedViewer ? 'Authorized Viewer' : 'View Only'}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                          {user.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          void signOutUser();
                        }}
                        className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-hairline)] px-3 font-mono text-[10px] text-[var(--text-primary)] uppercase"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
