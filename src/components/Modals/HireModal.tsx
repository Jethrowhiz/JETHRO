import React, { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface HireModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (name: string, reachChannel?: string) => void;
}

type ProjectType = 'Web Application' | 'Frontend Engineering' | 'AI System' | 'Web3 / Smart Contracts';

interface ProjectOption {
  type: ProjectType;
  title: string;
  subtitle: string;
}

const projectOptions: ProjectOption[] = [
  { type: 'Web Application', title: 'Full-Stack Web App', subtitle: 'React, APIs, database & auth' },
  { type: 'Frontend Engineering', title: 'Frontend Engineering', subtitle: 'TypeScript UI systems & speed' },
  { type: 'AI System', title: 'AI-Powered Feature', subtitle: 'LLM workflows & automation' },
  { type: 'Web3 / Smart Contracts', title: 'Web3 Protocol', subtitle: 'Wallets, Solidity or Clarity' },
];

export const HireModal: React.FC<HireModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [projectType, setProjectType] = useState<ProjectType>('Web Application');
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedDesc = description.trim();

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (trimmedDesc.length < 10) {
      setErrorMsg('Please include a brief project summary (at least 10 characters).');
      return;
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          subject: projectType,
          message: trimmedDesc,
          ...(honeypot ? { website: honeypot } : {}),
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        delivered?: boolean;
        error?: string;
      };

      if (response.ok && payload.delivered) {
        onClose();
        onSuccess(trimmedName, 'Email');
        setName('');
        setEmail('');
        setDescription('');
        return;
      }

      setErrorMsg(
        payload.error || 'Could not send inquiry right now. Please try again in a moment.'
      );
    } catch {
      setErrorMsg('Network error while sending inquiry. Please check your connection and try again.');
    } finally {
      window.clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hire-modal-title"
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
            className="relative z-10 w-full max-w-3xl bg-white rounded-2xl p-6 sm:p-8 shadow-2xl my-auto max-h-[92vh] overflow-y-auto border border-slate-200"
          >
            <div className="flex items-start justify-between pb-4 mb-5 border-b border-slate-200">
              <div>
                <h2
                  id="hire-modal-title"
                  className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight"
                >
                  Start a project conversation
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Send scope details directly to jethrosamson13@gmail.com
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                aria-label="Close inquiry dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6" noValidate>
              <input
                type="text"
                name="website"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />

              <div className="space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-2">
                    Focus area
                  </span>
                  <div className="space-y-2" role="radiogroup" aria-label="Focus area">
                    {projectOptions.map((opt) => {
                      const isSelected = projectType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setProjectType(opt.type)}
                          className={`w-full text-left flex items-center gap-3 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#FDF2F1] border-[#8B1E13]/30 text-[#0F172A]'
                              : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 border ${
                              isSelected ? 'border-[#8B1E13] bg-white' : 'border-slate-400'
                            }`}
                          >
                            {isSelected && <span className="w-2 h-2 rounded-full bg-[#8B1E13]" />}
                          </span>
                          <span>
                            <span className="block text-sm font-semibold text-[#0F172A]">
                              {opt.title}
                            </span>
                            <span className="block text-xs text-slate-500">{opt.subtitle}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-3.5 flex flex-col justify-between">
                <div className="space-y-3">
                  <div>
                    <label htmlFor="hire-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      Name
                    </label>
                    <input
                      id="hire-name"
                      type="text"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className="w-full bg-slate-50 rounded-lg px-3.5 py-2.5 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="hire-email" className="block text-xs font-semibold text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      id="hire-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full bg-slate-50 rounded-lg px-3.5 py-2.5 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="hire-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                      Project details
                    </label>
                    <textarea
                      id="hire-desc"
                      rows={4}
                      required
                      maxLength={2000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Goals, scope, or engineering role details..."
                      className="w-full bg-slate-50 rounded-lg px-3.5 py-2.5 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none resize-none"
                    />
                  </div>

                  {errorMsg && (
                    <p role="alert" className="text-xs text-[#8B1E13] font-medium">
                      {errorMsg}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-5 rounded-lg font-semibold text-sm text-white bg-[#8B1E13] hover:bg-[#70160D] disabled:opacity-60 transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending message...</span>
                    </>
                  ) : (
                    <span>Send Message</span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
