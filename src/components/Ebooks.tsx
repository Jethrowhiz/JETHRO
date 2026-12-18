import React, { useState } from 'react';
import { ArrowRight, BookOpen, Search } from 'lucide-react';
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
    <section
      id="ebooks"
      className="bg-white text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
              Published E-Book
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-[#0F172A]">
              Writing &amp; Publications
            </h2>
          </div>

          {ebooksData.length > 1 && (
            <div className="relative self-start sm:self-auto">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search publications"
                aria-label="Search e-books"
                className="bg-slate-50 text-xs sm:text-sm text-slate-800 placeholder-slate-400 pl-9 pr-4 py-2 rounded-lg border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none w-52 sm:w-60 transition-colors"
              />
            </div>
          )}
        </div>

        <div className="space-y-6">
          {filteredEbooks.map((book) => (
            <article
              key={book.id}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                <div className="md:col-span-4 lg:col-span-3 p-6 sm:p-8 flex items-center justify-center bg-white border-b md:border-b-0 md:border-r border-slate-200">
                  <button
                    type="button"
                    onClick={() => onOpenEbook(book)}
                    aria-label={`Open ${book.title} checkout and details`}
                    className="group w-40 sm:w-44 aspect-[2/3] rounded-md overflow-hidden border border-slate-200 shadow-md cursor-pointer focus-visible:outline-[#8B1E13]"
                  >
                    <img
                      src={book.coverImg}
                      alt={`${book.title} e-book cover`}
                      width={320}
                      height={480}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </button>
                </div>

                <div className="md:col-span-8 lg:col-span-9 p-6 sm:p-8 lg:p-10 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-3 text-xs font-mono text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#8B1E13]">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Digital Edition</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">/</span>
                      <span>{book.pages} pages</span>
                      <span className="text-slate-300" aria-hidden="true">/</span>
                      <span>{book.format || 'PDF Format'}</span>
                    </div>

                    <h3 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight mb-1">
                      {book.title}
                    </h3>
                    <p className="text-xs sm:text-sm font-medium text-slate-500 mb-3">
                      {book.subtitle}
                    </p>
                    <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl mb-5">
                      {book.synopsis}
                    </p>

                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-6">
                      {book.keyTopics.map((topic, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-[#8B1E13] mt-1.5 flex-shrink-0"
                            aria-hidden="true"
                          />
                          <span>{topic}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="block text-[11px] font-mono uppercase tracking-wider text-slate-500">
                        Price
                      </span>
                      <span className="text-xl font-extrabold text-[#0F172A] tabular-nums">
                        {book.price}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenEbook(book)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] transition-colors cursor-pointer"
                    >
                      <span>Get the E-book</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}

          {filteredEbooks.length === 0 && (
            <div className="py-12 text-center text-sm text-slate-500 border border-slate-200 rounded-xl">
              No e-books found matching &quot;{searchQuery}&quot;.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
