import React from 'react';
import { ArrowRight, FileText, Github, Linkedin } from 'lucide-react';
import { motion } from 'framer-motion';

interface HeroContentProps {
  onOpenHire?: () => void;
}

export const HeroContent: React.FC<HeroContentProps> = ({ onOpenHire }) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-start text-left max-w-2xl"
    >
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/90 text-xs font-medium text-slate-700 mb-4">
        <span className="w-2 h-2 rounded-full bg-emerald-600 flex-shrink-0" aria-hidden="true" />
        <span>Available for software engineering roles &amp; project work</span>
      </div>

      <p className="text-xs sm:text-sm font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
        Jethro Samson &mdash; Software Developer
      </p>

      <h1 className="text-3xl sm:text-4xl md:text-[44px] lg:text-[48px] font-extrabold leading-[1.12] tracking-[-0.015em] text-[#0F172A] mb-4">
        Building digital products that solve real-world problems.
      </h1>

      <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed max-w-xl mb-6">
        Software developer focused on{' '}
        <strong className="font-semibold text-[#0F172A]">Full-Stack Development</strong>,{' '}
        <strong className="font-semibold text-[#0F172A]">Frontend Engineering</strong>,{' '}
        <strong className="font-semibold text-[#0F172A]">AI-Powered Applications</strong>, and{' '}
        <strong className="font-semibold text-[#0F172A]">Web3 Development</strong> &mdash; shipping reliable interfaces, APIs, and production software systems.
      </p>

      <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto mb-6">
        <a
          href="#projects"
          className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors w-full sm:w-auto"
        >
          <span>Explore My Projects</span>
          <ArrowRight className="w-4 h-4" />
        </a>

        <button
          type="button"
          onClick={() => {
            if (onOpenHire) {
              onOpenHire();
            } else {
              document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
            }
          }}
          className="inline-flex items-center justify-center px-5 sm:px-6 py-3 rounded-lg text-sm font-semibold bg-white text-[#0F172A] border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer w-full sm:w-auto"
        >
          <span>Let&apos;s Work Together</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-slate-200 w-full text-xs sm:text-sm font-medium text-slate-600">
        <a
          href="https://github.com/Jethrowhiz"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-[#0F172A] transition-colors"
        >
          <Github className="w-4 h-4" />
          <span>GitHub</span>
        </a>
        <span className="text-slate-300" aria-hidden="true">/</span>
        <a
          href="https://www.linkedin.com/in/jethro-whiz-409b29397/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-[#0F172A] transition-colors"
        >
          <Linkedin className="w-4 h-4" />
          <span>LinkedIn</span>
        </a>
        <span className="text-slate-300" aria-hidden="true">/</span>
        <a
          href="#resume"
          className="inline-flex items-center gap-1.5 hover:text-[#8B1E13] transition-colors"
        >
          <FileText className="w-4 h-4" />
          <span>Resume</span>
        </a>
      </div>
    </motion.div>
  );
};
