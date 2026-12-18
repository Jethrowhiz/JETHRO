import React from 'react';
import { GraduationCap } from 'lucide-react';
import { ResumeAccess } from './ResumeAccess';

export const About: React.FC = () => {
  return (
    <section
      id="about"
      className="bg-slate-50/70 text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
                About &amp; Engineering Approach
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-[#0F172A]">
                Focused on clear architecture and dependable software
              </h2>
            </div>

            <div className="space-y-4 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              <p>
                I&apos;m <strong className="font-semibold text-[#0F172A]">Jethro Samson</strong>, a software developer with a background in{' '}
                <strong className="font-semibold text-[#0F172A]">Computer Science</strong> and experience shipping web applications across React, TypeScript, Python, and Web3 stacks.
              </p>
              <p>
                My engineering approach starts with solving the underlying problem clearly: designing explicit data boundaries, validating untrusted inputs, keeping API behavior predictable, and building clean interfaces that feel responsive without unnecessary visual noise.
              </p>
              <p>
                Across my work at Sandlip Oasis and independent software systems like Aela, NutriLens AI, and Taskmint, I focus on practical execution &mdash; taking applications from interface structure and backend endpoints through security hardening and production deployment.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#8B1E13] font-bold mb-1.5">
                  <GraduationCap className="w-4 h-4" />
                  <span>Education</span>
                </div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Computer Science
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Grounding practical web, backend, and AI engineering in software fundamentals, data structures, and systems design.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-mono uppercase tracking-wider text-[#8B1E13] font-bold mb-1.5">
                  Engineering Direction
                </div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Full-Stack, AI &amp; Web3 Products
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Open to international software engineering teams, product builds, and technical collaborations.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <ResumeAccess />
          </div>
        </div>
      </div>
    </section>
  );
};
