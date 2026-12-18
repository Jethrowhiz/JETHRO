import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  onOpenHire?: () => void;
}

const NAV_ITEMS = [
  { label: 'Projects', href: '#projects', id: 'projects' },
  { label: 'Experience', href: '#experience', id: 'experience' },
  { label: 'Skills', href: '#skills', id: 'skills' },
  { label: 'About', href: '#about', id: 'about' },
  { label: 'E-books', href: '#ebooks', id: 'ebooks' },
  { label: 'Contact', href: '#contact', id: 'contact' },
];

export const Navbar: React.FC<NavbarProps> = ({ onOpenHire }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');

  useEffect(() => {
    const sections = ['home', ...NAV_ITEMS.map((item) => item.id)];

    const handleScroll = () => {
      const scrollPos = window.scrollY + 140;
      let current = 'home';

      for (const sectionId of sections) {
        const el = document.getElementById(sectionId);
        if (el && scrollPos >= el.offsetTop) {
          current = sectionId;
        }
      }
      setActiveSection(current);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header
      id="main-header"
      className="fixed top-0 left-0 right-0 z-50 w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-[60] focus:px-3.5 focus:py-2 focus:rounded-lg focus:bg-[#0F172A] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
        <a
          href="#home"
          aria-label="Jethro Samson — Home"
          className="inline-flex items-center px-2 py-1 -ml-2 rounded-lg transition-colors hover:bg-slate-100 flex-shrink-0"
        >
          <BrandLogo size="sm" theme="light" />
        </a>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                className={`px-3 py-1.5 rounded-lg text-[13px] transition-colors ${
                  isActive
                    ? 'bg-slate-100 text-[#0F172A] font-semibold'
                    : 'text-slate-600 font-medium hover:text-[#0F172A] hover:bg-slate-50'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <a
            href="#resume"
            className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg text-[13px] font-medium text-slate-700 hover:text-[#0F172A] hover:bg-slate-100 transition-colors"
          >
            Resume
          </a>

          <button
            type="button"
            onClick={onOpenHire}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg text-[13px] font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors cursor-pointer"
          >
            Hire me
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-navigation-drawer"
          aria-label="Mobile Navigation"
          className="lg:hidden bg-white border-t border-slate-200 px-4 sm:px-6 py-4 shadow-lg"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                    isActive
                      ? 'bg-slate-100 text-[#0F172A] font-semibold'
                      : 'text-slate-700 font-medium hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <a
              href="#resume"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Resume
            </a>
            <div className="pt-3 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenHire?.();
                }}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors cursor-pointer"
              >
                Hire me
              </button>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};
