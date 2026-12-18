import React from 'react';
import { ArrowUpRight, Download, FileText, Github, Linkedin, Mail } from 'lucide-react';

/**
 * Resume configuration:
 * To enable direct PDF download:
 * 1. Place your real PDF at `public/assets/Jethro-Samson-Resume.pdf`
 * 2. Change `HAS_PUBLISHED_RESUME` to `true`
 */
export const RESUME_PDF_PATH = '/assets/Jethro-Samson-Resume.pdf';
export const HAS_PUBLISHED_RESUME = false;

export const ResumeAccess: React.FC = () => {
  return (
    <div
      id="resume"
      className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-9 h-9 rounded-lg bg-[#FDF2F1] text-[#8B1E13] flex items-center justify-center flex-shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#0F172A] leading-tight">
              Resume &amp; Profiles
            </h3>
            <p className="text-xs text-slate-500">Hiring &amp; technical background</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed mb-5">
          {HAS_PUBLISHED_RESUME
            ? 'Download a copy of my latest software engineering resume or review verified code and experience links below.'
            : 'My PDF resume is provided directly on request so recruiters and clients receive the most current version.'}
        </p>

        {HAS_PUBLISHED_RESUME ? (
          <a
            href={RESUME_PDF_PATH}
            download="Jethro-Samson-Resume.pdf"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors mb-5"
          >
            <Download className="w-4 h-4" />
            <span>Download Resume (PDF)</span>
          </a>
        ) : (
          <div className="space-y-2 mb-5">
            <a
              href="mailto:jethrosamson13@gmail.com?subject=Resume%20Request%20%E2%80%94%20Jethro%20Samson"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>Request Resume via Email</span>
            </a>
            <p className="text-xs text-slate-500 leading-relaxed">
              Verified PDF copy sent promptly upon request.
            </p>
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-slate-100 space-y-2">
        <a
          href="https://github.com/Jethrowhiz"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:text-[#0F172A] hover:bg-slate-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Github className="w-4 h-4 text-slate-500" />
            <span>github.com/Jethrowhiz</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400" />
        </a>

        <a
          href="https://www.linkedin.com/in/jethro-whiz-409b29397/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:text-[#0F172A] hover:bg-slate-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Linkedin className="w-4 h-4 text-slate-500" />
            <span>LinkedIn Profile</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400" />
        </a>

        <a
          href="mailto:jethrosamson13@gmail.com"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:text-[#0F172A] hover:bg-slate-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Mail className="w-4 h-4 text-slate-500" />
            <span>jethrosamson13@gmail.com</span>
          </span>
          <ArrowUpRight className="w-4 h-4 text-slate-400" />
        </a>
      </div>
    </div>
  );
};

