import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Github,
  Linkedin,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
} from 'lucide-react';

interface ContactProps {
  selectedService?: string;
  onSuccess?: (name: string, channel?: string) => void;
  onShowToast: (message: string) => void;
}

const INQUIRY_TYPES = [
  'Engineering Role / Opportunity',
  'Full-Stack / Web App Project',
  'Frontend Engineering',
  'AI Integration',
  'Web3 / Smart Contracts',
  'General / Collaboration',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const Contact: React.FC<ContactProps> = ({
  selectedService,
  onSuccess,
  onShowToast,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState(
    selectedService && INQUIRY_TYPES.includes(selectedService)
      ? selectedService
      : INQUIRY_TYPES[0]
  );
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (selectedService && INQUIRY_TYPES.includes(selectedService)) {
      setSubject(selectedService);
    }
  }, [selectedService]);

  const handleCopyEmail = () => {
    const emailAddress = 'jethrosamson13@gmail.com';
    navigator.clipboard
      .writeText(emailAddress)
      .then(() => {
        onShowToast('Email copied to clipboard');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        onShowToast(emailAddress);
      });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitStatus(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter your name (at least 2 characters).',
      });
      return;
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter a valid email address so Jethro can reply.',
      });
      return;
    }

    if (trimmedMessage.length < 10) {
      setSubmitStatus({
        type: 'error',
        text: 'Please write a short message (at least 10 characters) describing your inquiry.',
      });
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
          subject,
          message: trimmedMessage,
          ...(honeypot ? { website: honeypot } : {}),
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        delivered?: boolean;
        error?: string;
        message?: string;
      };

      if (!response.ok || !payload.delivered) {
        setSubmitStatus({
          type: 'error',
          text:
            payload.error ||
            'Unable to send your message right now. Please try again in a moment.',
        });
        return;
      }

      setSubmitStatus({
        type: 'success',
        text:
          payload.message ||
          "Your message has been sent successfully. I'll get back to you soon.",
      });
      void onSuccess;
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setSubmitStatus({
        type: 'error',
        text: 'Network error while sending your message. Please check your connection and try again.',
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="contact"
      className="bg-slate-50/70 text-[#0F172A] py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Column: Direct Professional Channels */}
          <div className="lg:col-span-5 min-w-0 space-y-6">
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#8B1E13] font-bold mb-2">
                Contact
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.02em] text-[#0F172A] mb-3">
                Let&apos;s work together
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                Open to software engineering roles, full-stack product builds, AI integrations, and Web3 collaborations. Reach out directly through any verified channel below or use the contact form.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              <div className="p-4 flex items-center justify-between gap-3">
                <a
                  href="mailto:jethrosamson13@gmail.com"
                  className="flex items-center gap-3 min-w-0 group"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#FDF2F1] text-[#8B1E13] flex items-center justify-center flex-shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      Email
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-[#0F172A] group-hover:text-[#8B1E13] truncate transition-colors">
                      jethrosamson13@gmail.com
                    </div>
                  </div>
                </a>

                <button
                  type="button"
                  onClick={handleCopyEmail}
                  aria-label="Copy email address"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 transition-colors cursor-pointer flex-shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href="https://github.com/Jethrowhiz"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center flex-shrink-0">
                    <Github className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      GitHub
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                      github.com/Jethrowhiz
                    </div>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#0F172A]" />
              </a>

              <a
                href="https://www.linkedin.com/in/jethro-whiz-409b29397/"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center flex-shrink-0">
                    <Linkedin className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      LinkedIn
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                      in/jethro-whiz-409b29397
                    </div>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#0F172A]" />
              </a>

              <a
                href="https://wa.me/2349124294337"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      WhatsApp
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                      +234 912 429 4337
                    </div>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 transition-colors" />
              </a>

              <a
                href="tel:+2347077038404"
                className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center flex-shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      Phone
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-[#0F172A]">
                      +234 707 703 8404
                    </div>
                  </div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#0F172A]" />
              </a>
            </div>
          </div>

          {/* Right Column: Validated Inquiry Form */}
          <div className="lg:col-span-7 min-w-0">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {/* Hidden Bot Honeypot */}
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Name
                    </label>
                    <input
                      id="contact-name"
                      name="name"
                      type="text"
                      required
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      id="contact-email"
                      name="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-subject"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Subject
                  </label>
                  <select
                    id="contact-subject"
                    name="subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 text-sm text-[#0F172A] border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none transition-colors"
                  >
                    {INQUIRY_TYPES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="contact-message"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Message
                    </label>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {message.length}/2000
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={4}
                    required
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share context about the engineering role, project scope, or timeline..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 text-sm text-[#0F172A] placeholder-slate-400 border border-slate-200 focus:bg-white focus:border-[#8B1E13] focus:outline-none transition-colors resize-y"
                  />
                </div>

                {submitStatus && (
                  <div
                    role={submitStatus.type === 'success' ? 'status' : 'alert'}
                    aria-live="polite"
                    className={`rounded-xl border p-3.5 text-xs sm:text-sm ${
                      submitStatus.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-[#FDF2F1] border-[#8B1E13]/20 text-[#70160D]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {submitStatus.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 flex-shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-[#8B1E13] mt-0.5 flex-shrink-0" />
                      )}
                      <p className="leading-relaxed">{submitStatus.text}</p>
                    </div>
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-[#8B1E13] text-white hover:bg-[#70160D] disabled:opacity-60 transition-colors cursor-pointer w-full sm:w-auto"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sending message...</span>
                      </>
                    ) : (
                      <>
                        <span>Send Message</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <span className="text-xs text-slate-500">
                    Delivered directly to jethrosamson13@gmail.com
                  </span>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
