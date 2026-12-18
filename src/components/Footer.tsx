import React from 'react';
import { ArrowUp, Github, Linkedin, Mail } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export const Footer: React.FC = () => {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-white text-slate-600 pt-10 pb-8 px-4 sm:px-6 lg:px-8 border-t border-slate-200">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b border-slate-100">
          <div>
            <a href="#home" className="inline-flex items-center" aria-label="Jethro Samson — Home">
              <BrandLogo size="md" theme="light" />
            </a>
            <p className="text-xs text-slate-500 mt-1.5">
              Software Developer &middot; Full-Stack, Frontend, AI &amp; Web3
            </p>
          </div>

          <nav aria-label="Footer Navigation">
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium text-slate-600">
              <li><a href="#projects" className="hover:text-[#0F172A] transition-colors">Projects</a></li>
              <li><a href="#experience" className="hover:text-[#0F172A] transition-colors">Experience</a></li>
              <li><a href="#skills" className="hover:text-[#0F172A] transition-colors">Skills</a></li>
              <li><a href="#about" className="hover:text-[#0F172A] transition-colors">About</a></li>
              <li><a href="#ebooks" className="hover:text-[#0F172A] transition-colors">E-books</a></li>
              <li><a href="#contact" className="hover:text-[#0F172A] transition-colors">Contact</a></li>
            </ul>
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="https://github.com/Jethrowhiz"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Jethro Samson on GitHub"
              className="p-2 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors"
            >
              <Github className="w-4 h-4" />
            </a>
            <a
              href="https://www.linkedin.com/in/jethro-whiz-409b29397/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Jethro Samson on LinkedIn"
              className="p-2 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors"
            >
              <Linkedin className="w-4 h-4" />
            </a>
            <a
              href="mailto:jethrosamson13@gmail.com"
              aria-label="Email Jethro Samson"
              className="p-2 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors"
            >
              <Mail className="w-4 h-4" />
            </a>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} Jethro Samson. All rights reserved.</p>
          <button
            type="button"
            onClick={scrollToTop}
            className="hover:text-[#8B1E13] transition-colors inline-flex items-center gap-1.5 font-semibold cursor-pointer py-1"
          >
            <span>Back to top</span>
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </footer>
  );
};
