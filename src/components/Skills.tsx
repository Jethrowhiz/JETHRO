import React from 'react';
import { skillsData } from '../data/skillsData';

export const Skills: React.FC = () => {
  return (
    <section
      id="skills"
      className="bg-white text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="max-w-2xl mb-10 sm:mb-12">
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
            Technical Skills
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-[#0F172A] mb-3">
            Software &amp; Web3 Technologies
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Core software engineering and Web3 technologies directly backed by shipped applications, database schemas, and active repositories.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-5 sm:gap-6">
          {skillsData.map((category, index) => (
            <div
              key={category.title}
              className={`rounded-xl border border-slate-200 bg-slate-50/50 p-5 sm:p-6 flex flex-col justify-between ${
                index < 3
                  ? 'lg:col-span-2'
                  : 'lg:col-span-3'
              } ${index === 4 ? 'md:col-span-2 lg:col-span-3' : ''}`}
            >
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight mb-0.5">
                  {category.title}
                </h3>
                <p className="text-xs text-slate-500 mb-4">{category.subtitle}</p>

                <ul className="flex flex-wrap gap-2">
                  {category.skills.map((skill) => (
                    <li
                      key={skill}
                      className="px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-white text-slate-800 border border-slate-200"
                    >
                      {skill}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
