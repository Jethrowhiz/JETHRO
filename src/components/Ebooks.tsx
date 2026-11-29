import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { ebooksData } from '../data/ebooksData';
import { Ebook } from './Modals/EbookModal';

interface EbooksProps {
  onOpenEbook: (ebook: Ebook) => void;
}

export const Ebooks: React.FC<EbooksProps> = ({ onOpenEbook }) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredEbooks = ebooksData.filter((book) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      book.title.toLowerCase().includes(q) ||
      book.subtitle.toLowerCase().includes(q) ||
      book.author.toLowerCase().includes(q)
    );
  });

  return (
    <section id="ebooks" className="bg-white text-[#111827] py-10 sm:py-12 lg:py-16 px-4 sm:px-6 lg:px-8 border-b border-gray-200">
      <div className="max-w-6xl mx-auto">
        
        {/* Section Header: Title & Total Count on Left, Search Bar on Right */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
          <div>
            <h2 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold text-[#111827] tracking-tight">
              E-books
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 font-normal mt-0.5">
              {filteredEbooks.length} in total
            </p>
          </div>

          {/* Search Pill Input */}
          <div className="relative self-start sm:self-auto">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="bg-gray-100/90 text-xs sm:text-sm text-gray-800 placeholder-gray-400 pl-9 pr-4 py-2 rounded-full focus:outline-none focus:ring-1 focus:ring-gray-300 w-48 sm:w-56 transition-all border border-transparent focus:border-gray-300"
            />
          </div>
        </div>

        {/* E-books Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
          <AnimatePresence mode="popLayout">
            {filteredEbooks.map((book) => (
              <motion.div
                key={book.id}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1 flex flex-col group"
              >
                {/* Book Cover Center Display */}
                <div
                  onClick={() => onOpenEbook(book)}
                  className="py-8 sm:py-9 px-6 flex items-center justify-center bg-gray-50/50 border-b border-gray-100 cursor-pointer"
                >
                  <div className="w-[150px] sm:w-[165px] aspect-[2/3] rounded-[6px] overflow-hidden shadow-[0_12px_28px_-6px_rgba(0,0,0,0.32)] transition-transform duration-500 group-hover:scale-105 group-hover:shadow-[0_18px_36px_-6px_rgba(0,0,0,0.38)] bg-gray-900 border border-gray-900/10">
                    <img
                      src={book.coverImg}
                      alt={book.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                </div>

                {/* Card Content Body */}
                <div className="p-5 sm:p-6 flex flex-col justify-between flex-1">
                  <div>
                    {/* Book Title */}
                    <h3
                      onClick={() => onOpenEbook(book)}
                      className="text-base sm:text-lg font-bold text-[#111827] tracking-tight mb-1 group-hover:text-[#8B1E13] transition-colors cursor-pointer"
                    >
                      {book.title}
                    </h3>

                    {/* Metadata: Pages & Readers count */}
                    <p className="text-xs text-gray-500 leading-normal mb-4">
                      {book.pages} pages · {book.readers} readers
                    </p>
                  </div>

                  {/* Card Bottom: Price on Left, Action Link on Right */}
                  <div className="flex items-center justify-between pt-4 mt-2 border-t border-gray-100">
                    <span className="text-base sm:text-lg font-extrabold text-[#111827]">
                      {book.price}
                    </span>

                    <button
                      type="button"
                      onClick={() => onOpenEbook(book)}
                      className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#8B1E13] hover:text-[#70160D] transition-colors group/link cursor-pointer"
                    >
                      <span>Get the e-book</span>
                      <span className="text-base leading-none transition-transform duration-200 group-hover/link:translate-x-0.5">&rsaquo;</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {filteredEbooks.length === 0 && (
            <div className="col-span-full py-12 text-center text-sm text-gray-500">
              No e-books found matching &quot;{searchQuery}&quot;.
            </div>
          )}
        </div>

      </div>
    </section>
  );
};

