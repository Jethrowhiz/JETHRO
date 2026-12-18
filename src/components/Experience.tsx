import React from 'react';
import { Briefcase } from 'lucide-react';
import { experienceData } from '../data/experienceData';

export const Experience: React.FC = () => {
  return (
    <section
      id="experience"
      className="bg-slate-50/70 text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
              Experience
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-[#0F172A] mb-3">
              Professional Engineering History
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Practical frontend product delivery alongside independent full-stack, AI, and Web3 software systems.
            </p>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {experienceData.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 text-[#8B1E13] font-semibold text-sm mb-1">
                      <Briefcase className="w-4 h-4 flex-shrink-0" />
                      <span>{item.company}</span>
                    </div>
                    <h3 className="text-xl font-bold text-[#0F172A] tracking-tight">
                      {item.role}
                    </h3>
                  </div>

                  <div className="sm:text-right flex-shrink-0">
                    <span className="inline-block px-3 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-semibold">
                      {item.period}
                    </span>
                  </div>
                </div>

                <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed mb-4">
                  {item.summary}
                </p>

                <ul className="space-y-2.5 mb-6">
                  {item.contributions.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-slate-600 leading-relaxed"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#8B1E13] mt-2 flex-shrink-0"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap gap-1.5 pt-4 border-t border-slate-100">
                  {item.technologies.map((tech) => (
                    <span
                      key={tech}
                      className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-slate-100 text-slate-700"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

