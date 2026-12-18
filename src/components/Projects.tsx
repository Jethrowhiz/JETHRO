import React from 'react';
import { ArrowRight, ArrowUpRight, Code2, FileText } from 'lucide-react';
import { Project } from '../types';
import { projectsData } from '../data/projectsData';

interface ProjectsProps {
  onOpenPreview: (project: Project) => void;
  onOpenCode: (project: Project) => void;
}

const getStatusBadgeClasses = (status: Project['status']): string => {
  switch (status) {
    case 'Production':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Active Development':
      return 'bg-[#FDF2F1] text-[#8B1E13] border-[#8B1E13]/20';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const Projects: React.FC<ProjectsProps> = ({ onOpenPreview, onOpenCode }) => {
  const aelaProject = projectsData.find((p) => p.id === 'aela');
  const primaryGridProjects = projectsData.filter(
    (p) => p.id !== 'aela' && p.featured
  );
  const secondaryProjects = projectsData.filter(
    (p) => p.id !== 'aela' && !p.featured
  );

  return (
    <section
      id="projects"
      className="bg-white text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="max-w-2xl mb-10 sm:mb-12">
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
            Selected Engineering Work
          </p>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-[-0.02em] text-[#0F172A] mb-3">
            Software systems built end to end
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Focused on practical problem-solving across Python AI backends, full-stack TypeScript web applications, and smart-contract Web3 workflows. Work in progress is labeled explicitly.
          </p>
        </div>

        {/* Tier 1: Flagship Case Study — Aela Desktop AI Assistant */}
        {aelaProject && (
          <article className="mb-8 sm:mb-10 rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-7 min-w-0 p-6 sm:p-8 lg:p-10 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-4">
                    <span className="px-2.5 py-1 rounded-md text-[11px] font-mono uppercase tracking-wider font-bold bg-[#0F172A] text-white">
                      {aelaProject.badge}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border ${getStatusBadgeClasses(
                        aelaProject.status
                      )}`}
                    >
                      {aelaProject.status}
                    </span>
                  </div>

                  <h3 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight mb-1.5">
                    {aelaProject.title}
                  </h3>
                  <p className="text-sm sm:text-base font-medium text-[#8B1E13] mb-4">
                    {aelaProject.subtitle}
                  </p>

                  <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed mb-5">
                    {aelaProject.summary}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-white border border-slate-200/90 mb-5">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-semibold mb-1">
                        Problem Solved
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                        Reduces desktop context-switching by providing an always-available Windows 10/11 assistant with persistent session memory and system-tray workflows.
                      </p>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-semibold mb-1">
                        Engineering Contribution
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                        Architected the Python/FastAPI backend orchestrator, persistent memory structure, Electron/React desktop shell, and isolated web assistant API.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 mb-6">
                    {aelaProject.tech.map((tech) => (
                      <span
                        key={tech}
                        className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-white text-slate-700 border border-slate-200"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => onOpenPreview(aelaProject)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Read Engineering Case Study</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenCode(aelaProject)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-white text-[#0F172A] border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Code2 className="w-4 h-4" />
                    <span>Architecture Excerpt</span>
                  </button>

                  <a
                    href={aelaProject.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#0F172A] transition-colors sm:ml-auto"
                  >
                    <span>{aelaProject.repoLabel || 'GitHub'}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 min-w-0 bg-slate-900 p-5 sm:p-6 flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-slate-200">
                <button
                  type="button"
                  onClick={() => onOpenPreview(aelaProject)}
                  className="group block w-full text-left rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950 focus-visible:outline-white cursor-pointer"
                  aria-label="Open Aela desktop assistant case study"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden">
                    <img
                      src={aelaProject.mockupImg}
                      alt="Aela desktop voice and assistant companion widget interface"
                      width={800}
                      height={500}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                </button>
                {aelaProject.mockupCaption && (
                  <p className="mt-3 text-[11px] font-mono text-slate-400 leading-relaxed">
                    {aelaProject.mockupCaption}
                  </p>
                )}
              </div>
            </div>
          </article>
        )}

        {/* Tier 2: Featured Engineering Projects */}
        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 ${
            secondaryProjects.length > 0 ? 'mb-8' : ''
          }`}
        >
          {primaryGridProjects.map((project) => (
            <article
              key={project.id}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
            >
              <div>
                <button
                  type="button"
                  onClick={() => onOpenPreview(project)}
                  className="group block w-full aspect-[16/10] overflow-hidden bg-slate-100 border-b border-slate-200 cursor-pointer"
                  aria-label={`Inspect ${project.title} case study`}
                >
                  <img
                    src={project.mockupImg}
                    alt={`${project.title} — ${project.categoryLabel} preview`}
                    width={1024}
                    height={560}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>

                <div className="p-6 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-slate-500">
                      {project.categoryLabel}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${getStatusBadgeClasses(
                        project.status
                      )}`}
                    >
                      {project.status}
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight mb-1.5">
                    {project.title}
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-[#8B1E13] mb-3">
                    {project.subtitle}
                  </p>
                  <p className="text-sm text-slate-600 leading-relaxed mb-4">
                    {project.summary}
                  </p>

                  <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 mb-4">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold mb-0.5">
                        Problem Solved
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                        {project.caseStudy.problem}
                      </p>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200/80">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold mb-0.5">
                        My Contribution
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                        {project.caseStudy.contribution}
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-1.5 mb-5">
                    {project.features.slice(0, 2).map((feature, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#8B1E13] mt-1.5 flex-shrink-0"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap gap-1.5">
                    {project.tech.map((t) => (
                      <span
                        key={t}
                        className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-slate-100 text-slate-700"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-6 sm:px-7 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenPreview(project)}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#8B1E13] hover:text-[#70160D] transition-colors cursor-pointer"
                  >
                    <span>Case Study</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={() => onOpenCode(project)}
                    className="text-xs sm:text-sm font-medium text-slate-600 hover:text-[#0F172A] transition-colors cursor-pointer"
                  >
                    Architecture
                  </button>
                </div>

                <a
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#0F172A] transition-colors"
                >
                  <span>{project.repoLabel || 'GitHub'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </article>
          ))}
        </div>

        {/* Tier 3: Production Platform Architecture Highlight */}
        {secondaryProjects.map((project) => (
          <article
            key={project.id}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-slate-500">
                  {project.categoryLabel}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${getStatusBadgeClasses(
                    project.status
                  )}`}
                >
                  {project.status}
                </span>
              </div>

              <h3 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight mb-1.5">
                {project.title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                {project.summary}
              </p>

              <div className="flex flex-wrap gap-1.5">
                {project.tech.map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-white text-slate-700 border border-slate-200"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap lg:flex-col items-stretch lg:items-end gap-2.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => onOpenPreview(project)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white text-[#0F172A] border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <span>Inspect Architecture</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-4 px-1 text-xs sm:text-sm font-semibold">
                {project.liveUrl && (
                  <a
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#8B1E13] hover:text-[#70160D] transition-colors"
                  >
                    <span>{project.liveLabel || 'Live Site'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-[#0F172A] transition-colors"
                >
                  <span>{project.repoLabel || 'Repository'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
