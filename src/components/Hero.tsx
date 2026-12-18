import React from 'react';
import { HeroContent } from './HeroContent';
import { HeroPortrait } from './HeroPortrait';
import { TechnologyMarquee } from './TechnologyMarquee';

interface HeroProps {
  onOpenHire?: () => void;
}

export const Hero: React.FC<HeroProps> = ({ onOpenHire }) => {
  return (
    <div className="w-full bg-white">
      <section
        id="home"
        className="bg-white text-[#0F172A] pt-8 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20 px-4 sm:px-6 lg:px-8"
      >
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 order-2 lg:order-1 min-w-0">
              <HeroContent onOpenHire={onOpenHire} />
            </div>

            <div className="lg:col-span-5 order-1 lg:order-2 flex justify-center lg:justify-end min-w-0">
              <HeroPortrait />
            </div>
          </div>
        </div>
      </section>

      <TechnologyMarquee />
    </div>
  );
};
