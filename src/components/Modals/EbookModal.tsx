import React from 'react';
import { X, Check, BookOpen, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export interface Ebook {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  pages: number;
  readers: number | string;
  price: string;
  coverImg: string;
  synopsis: string;
  keyTopics: string[];
}

interface EbookModalProps {
  ebook: Ebook | null;
  isOpen: boolean;
  onClose: () => void;
}

export const EbookModal: React.FC<EbookModalProps> = ({
  ebook,
  isOpen,
  onClose,
}) => {
  if (!ebook) return null;

  const handleGetViaWhatsApp = () => {
    const text = encodeURIComponent(
      `Hi Jethro, I would like to get a copy of your e-book "${ebook.title}". Please send me the payment and download details.`
    );
    const isMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const waProtocol = `whatsapp://send?phone=2349124294337&text=${text}`;
    const waWeb = `https://api.whatsapp.com/send?phone=2349124294337&text=${text}`;

    if (isMobile) {
      window.location.href = waProtocol;
    } else {
      window.location.href = waProtocol;
      setTimeout(() => {
        if (document.hasFocus()) {
          window.location.href = waWeb;
        }
      }, 1200);
    }
  };

  const handleGetViaEmail = () => {
    const subject = encodeURIComponent(`E-book Order: ${ebook.title}`);
    const body = encodeURIComponent(
      `Hi Jethro,\n\nI would like to purchase your e-book "${ebook.title}" (${ebook.price}).\n\nPlease let me know how to proceed with payment and receiving the digital copy.\n\nThank you!`
    );
    window.location.href = `mailto:jethrosamson13@gmail.com?subject=${subject}&body=${body}`;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full max-w-2xl bg-white rounded-3xl p-6 sm:p-8 md:p-9 shadow-2xl border border-gray-100 my-auto max-h-[92vh] overflow-y-auto"
          >
            {/* Header */}
            <div className="flex items-start justify-between pb-4 border-b border-gray-100">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#8B1E13]/10 text-[#8B1E13]">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Author Edition E-Book</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 sm:p-2 -mr-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 pt-5 sm:pt-6 items-start">
              
              {/* Cover Column */}
              <div className="sm:col-span-5 flex flex-col items-center">
                <div className="w-full max-w-[200px] aspect-[2/3] rounded-xl overflow-hidden shadow-[0_16px_36px_-8px_rgba(0,0,0,0.35)] border border-gray-900/10 bg-gray-900">
                  <img
                    src={ebook.coverImg}
                    alt={ebook.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="mt-3 text-center">
                  <div className="text-xl font-extrabold text-[#111827]">
                    {ebook.price}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    Instant Digital PDF / ePub
                  </div>
                </div>
              </div>

              {/* Details Column */}
              <div className="sm:col-span-7 flex flex-col">
                <h3 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight leading-tight">
                  {ebook.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#8B1E13] font-medium mt-1 leading-snug">
                  {ebook.subtitle}
                </p>
                <div className="text-xs text-gray-500 mt-1 mb-4">
                  By {ebook.author} · {ebook.pages} pages · {ebook.readers} readers
                </div>

                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mb-4">
                  {ebook.synopsis}
                </p>

                {/* Key Insights */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-gray-50 border border-gray-100 mb-5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">
                    Inside this book
                  </h4>
                  <ul className="space-y-1.5">
                    {ebook.keyTopics.map((topic, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-gray-700">
                        <Check className="w-3.5 h-3.5 text-[#8B1E13] flex-shrink-0 mt-0.5" />
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Actions */}
                <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleGetViaWhatsApp}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full text-xs sm:text-sm font-semibold bg-[#70160D] text-white hover:bg-[#59120A] shadow-sm transition-all cursor-pointer"
                  >
                    <span>Get on WhatsApp</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleGetViaEmail}
                    className="w-full sm:w-auto inline-flex items-center justify-center py-3 px-5 rounded-full text-xs sm:text-sm font-semibold bg-gray-100 text-gray-800 hover:bg-gray-200 transition-all cursor-pointer"
                  >
                    <span>Order via Email</span>
                  </button>
                </div>
              </div>

            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

