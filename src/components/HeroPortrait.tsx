import React from 'react';
import { motion } from 'framer-motion';

export const HeroPortrait: React.FC = () => {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="w-56 sm:w-64 md:w-72 lg:w-[340px] flex-shrink-0"
    >
      <div className="aspect-square rounded-2xl overflow-hidden bg-[#F4F4F6] border border-slate-200 shadow-sm">
        <img
          src="/assets/images/jethro-portrait.jpg"
          alt="Portrait of Jethro Samson, Software Developer"
          width={760}
          height={760}
          loading="eager"
          decoding="async"
          className="w-full h-full object-cover object-top"
          onError={(e) => {
            const img = e.currentTarget as HTMLImageElement;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = '/assets/images/jethro-hero-grey.png';
            }
          }}
        />
      </div>
    </motion.div>
  );
};
