import React, { useEffect, useState } from 'react';
import { X, Check, ArrowRight, ArrowUpRight } from 'lucide-react';
import { Project } from '../../types';
import { motion, AnimatePresence } from 'framer-motion';

interface ProjectModalProps {
  project: Project | null;
  initialTab?: 'preview' | 'code';
  isOpen: boolean;
  onClose: () => void;
  onOpenHire?: () => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  project,
  initialTab = 'preview',
  isOpen,
  onClose,
  onOpenHire,
}) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab, project?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!project) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 md:p-8 shadow-2xl"
          >
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-md text-[11px] font-mono uppercase tracking-wider font-bold bg-[#FDF2F1] text-[#8B1E13] border border-[#8B1E13]/20">
                  {project.status}
                </span>

                <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab('preview')}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeTab === 'preview'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    Case Study
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('code')}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeTab === 'code'
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    Architecture Code
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close project case study"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Title */}
            <h3
              id="project-modal-title"
              className="text-xl sm:text-2xl md:text-3xl font-extrabold text-[#0F172A] tracking-tight mb-1"
            >
              {project.title}
            </h3>
            <p className="text-xs sm:text-sm font-medium text-[#8B1E13] mb-5">
              {project.subtitle}
            </p>

            {activeTab === 'preview' ? (
              <div className="space-y-5">
                <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                  {project.summary}
                </p>

                {/* Preview Screenshot */}
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <div className="aspect-[16/9] w-full overflow-hidden">
                    <img
                      src={project.mockupImg}
                      alt={`${project.title} visual preview`}
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  {project.mockupCaption && (
                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] font-mono text-slate-600">
                      {project.mockupCaption}
                    </div>
                  )}
                </div>

                {/* Key Metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {project.metrics.map((m, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
                        {m.label}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[#0F172A] mt-0.5">
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Problem & Contribution */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Problem Solved
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {project.caseStudy.problem}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Technical Contribution
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {project.caseStudy.contribution}
                    </p>
                  </div>
                </div>

                {project.caseStudy.motivation && (
                  <div className="p-4 rounded-xl bg-white border border-slate-200">
                    <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Why I Built It
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {project.caseStudy.motivation}
                    </p>
                  </div>
                )}

                {/* Architecture Breakdown */}
                {project.caseStudy.architecture && project.caseStudy.architecture.length > 0 && (
                  <div className="p-4 sm:p-5 rounded-xl bg-white border border-slate-200">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-[#8B1E13] mb-3">
                      System Architecture
                    </h4>
                    <ul className="space-y-2">
                      {project.caseStudy.architecture.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed"
                        >
                          <Check className="w-4 h-4 text-[#8B1E13] flex-shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Decisions */}
                {project.caseStudy.decisions && project.caseStudy.decisions.length > 0 && (
                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-[#0F172A] mb-3">
                      Engineering Decisions
                    </h4>
                    <ul className="space-y-2">
                      {project.caseStudy.decisions.map((decision, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#8B1E13] mt-2 flex-shrink-0" />
                          <span>{decision}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Challenges & Resolutions */}
                {project.caseStudy.challenges && project.caseStudy.challenges.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500">
                      Challenges &amp; Solutions
                    </h4>
                    {project.caseStudy.challenges.map((entry, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-white border border-slate-200 space-y-1.5"
                      >
                        <p className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                          Challenge: {entry.challenge}
                        </p>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          Approach: {entry.resolution}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Core Features */}
                <div className="p-4 sm:p-5 rounded-xl bg-white border border-slate-200">
                  <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500 mb-3">
                    Key Capabilities
                  </h4>
                  <ul className="space-y-2">
                    {project.features.map((f, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700"
                      >
                        <Check className="w-4 h-4 text-[#8B1E13] flex-shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {project.caseStudy.technicalInterest && (
                  <div className="p-4 rounded-xl bg-[#FDF2F1]/70 border border-[#8B1E13]/15">
                    <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#8B1E13] mb-1">
                      Why It Matters Technically
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {project.caseStudy.technicalInterest}
                    </p>
                  </div>
                )}

                {/* Stack */}
                <div className="flex flex-wrap gap-1.5">
                  {project.tech.map((t) => (
                    <span
                      key={t}
                      className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-slate-100 text-slate-800"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-xs font-mono text-slate-500">
                  Illustrative Architecture Snippet ({project.categoryLabel})
                </div>
                <pre className="p-4 sm:p-5 rounded-xl bg-[#0F172A] text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800">
                  <code>{project.codeSnippet}</code>
                </pre>
              </div>
            )}

            {/* Bottom Actions */}
            <div className="pt-5 mt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHire?.();
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors cursor-pointer"
              >
                <span>Discuss Similar Work</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-4 w-full sm:w-auto justify-center sm:justify-end">
                {project.liveUrl && (
                  <a
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs sm:text-sm font-semibold text-[#8B1E13] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{project.liveLabel || 'Live Site'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs sm:text-sm font-semibold text-[#0F172A] hover:underline inline-flex items-center gap-1"
                >
                  <span>{project.repoLabel || 'View on GitHub'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
