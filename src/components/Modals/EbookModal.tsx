import React, { useEffect, useState } from 'react';
import { X, Check, BookOpen, ArrowRight, ShieldCheck, CreditCard, Loader2, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  initializeServerCheckout,
  openPaystackCheckout,
  requestSignedDownloadUrl,
  verifyServerPayment,
} from '../../utils/paystack';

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
  initialReference?: string;
  onClose: () => void;
}

export const EbookModal: React.FC<EbookModalProps> = ({
  ebook,
  isOpen,
  initialReference,
  onClose,
}) => {
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [downloadToken, setDownloadToken] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const verifyAndComplete = async (reference: string) => {
    setIsVerifying(true);
    setErrorMsg('');
    try {
      const result = await verifyServerPayment(reference);
      setPaymentReference(result.reference);
      setDownloadToken(result.downloadToken);
      setEmailSent(Boolean(result.emailSent));
      setPaymentSuccess(true);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not verify payment. Please contact support with your reference.');
    } finally {
      setIsPaying(false);
      setIsVerifying(false);
    }
  };

  useEffect(() => {
    if (isOpen && initialReference && !paymentSuccess && !isVerifying) {
      verifyAndComplete(initialReference);
    }
  }, [isOpen, initialReference]);

  if (!ebook) return null;

  const handlePaystackPayment = async () => {
    setErrorMsg('');
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address to receive the e-book.');
      return;
    }

    setIsPaying(true);

    try {
      // Only send bookId and email to the server; price & currency are resolved server-side
      const init = await initializeServerCheckout({
        bookId: ebook.id,
        email: email.trim(),
        website: honeypot,
      });

      openPaystackCheckout({
        accessCode: init.accessCode,
        authorizationUrl: init.authorizationUrl,
        onSuccess: (verifiedRef) => {
          verifyAndComplete(verifiedRef || init.reference);
        },
        onCancel: () => {
          setIsPaying(false);
        },
        onError: (msg) => {
          setIsPaying(false);
          setErrorMsg(msg);
        },
      });
    } catch (err: any) {
      setIsPaying(false);
      setErrorMsg(err.message || 'Payment initialization failed. Please try again.');
    }
  };

  const handleSecureDownload = async () => {
    if (!downloadToken) return;
    setIsDownloading(true);
    setErrorMsg('');
    try {
      const { downloadUrl } = await requestSignedDownloadUrl(downloadToken);
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to generate download link.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleGetViaWhatsApp = () => {
    const text = encodeURIComponent(
      `Hi Jethro, I would like to get a copy of your e-book "${ebook.title}" (${ebook.price}). Please share payment details.`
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

  const handleResetAndClose = () => {
    setPaymentSuccess(false);
    setEmailSent(false);
    setPaymentReference('');
    setDownloadToken('');
    setEmail('');
    setHoneypot('');
    setErrorMsg('');
    onClose();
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
            onClick={handleResetAndClose}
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
                onClick={handleResetAndClose}
                className="p-1.5 sm:p-2 -mr-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            {/* Verifying Overlay State */}
            {isVerifying ? (
              <div className="py-12 text-center flex flex-col items-center">
                <Loader2 className="w-10 h-10 text-[#0BA4DB] animate-spin mb-4" />
                <h3 className="text-xl font-bold text-[#111827] mb-1">
                  Verifying Payment...
                </h3>
                <p className="text-sm text-gray-500 max-w-sm">
                  Confirming your transaction directly with Paystack. Please wait a moment.
                </p>
              </div>
            ) : paymentSuccess ? (
              /* Verified Success State View */
              <div className="py-8 text-center flex flex-col items-center">
                <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                  <Check className="w-7 h-7 stroke-[2.5]" />
                </div>
                <h3 className="text-2xl font-bold text-[#111827] mb-2">
                  Payment Verified!
                </h3>
                <p className="text-xs text-gray-400 font-mono mb-3">
                  Ref: {paymentReference}
                </p>
                <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed mb-6">
                  Thank you! Your payment of <strong>{ebook.price}</strong> for <strong>{ebook.title}</strong> has been verified.{' '}
                  {emailSent
                    ? `A copy has also been sent to ${email || 'your email'}.`
                    : 'Click the button below to download your PDF copy directly.'}
                </p>

                {errorMsg && (
                  <p className="text-xs text-red-600 mb-4 font-medium">{errorMsg}</p>
                )}

                <div className="flex flex-col gap-3 w-full max-w-xs">
                  {downloadToken && (
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={handleSecureDownload}
                      className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-semibold bg-[#70160D] text-white hover:bg-[#59120A] transition-all cursor-pointer disabled:opacity-70"
                    >
                      {isDownloading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Preparing Secure Link...</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          <span>Download E-Book (PDF)</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="w-full inline-flex items-center justify-center px-6 py-3 rounded-full text-xs sm:text-sm font-semibold bg-gray-100 text-gray-800 hover:bg-gray-200 transition-all cursor-pointer"
                  >
                    <span>Done</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Normal Purchase View */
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
                    <div className="text-2xl font-extrabold text-[#111827]">
                      {ebook.price}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      Instant Digital Download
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
                  <div className="text-xs text-gray-500 mt-1 mb-3">
                    By {ebook.author} · {ebook.pages} pages · {ebook.readers} readers
                  </div>

                  <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mb-4">
                    {ebook.synopsis}
                  </p>

                  {/* Key Insights */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-gray-50 border border-gray-100 mb-4">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                      Inside this book
                    </h4>
                    <ul className="space-y-1">
                      {ebook.keyTopics.map((topic, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 text-xs text-gray-700">
                          <Check className="w-3.5 h-3.5 text-[#8B1E13] flex-shrink-0 mt-0.5" />
                          <span>{topic}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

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

                  {/* Delivery Email Input */}
                  <div className="mb-3">
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Enter email to receive e-book:
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. reader@example.com"
                      className="w-full bg-[#F3F4F6] rounded-xl px-4 py-2.5 text-xs sm:text-sm text-gray-800 placeholder-gray-400 border border-gray-200 focus:outline-none focus:ring-1 focus:ring-gray-400 transition-all"
                    />
                    {errorMsg && (
                      <p className="text-xs text-red-600 mt-1 font-medium">{errorMsg}</p>
                    )}
                  </div>

                  {/* Paystack Primary Button */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isPaying}
                      onClick={handlePaystackPayment}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full text-xs sm:text-sm font-semibold bg-[#0BA4DB] hover:bg-[#088fbf] active:scale-[0.99] text-white shadow-sm hover:shadow transition-all cursor-pointer disabled:opacity-70"
                    >
                      {isPaying ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Initializing Secure Checkout...</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4" />
                          <span>Pay with Paystack · {ebook.price}</span>
                        </>
                      )}
                    </button>

                    {/* Secondary WhatsApp / Alternative */}
                    <button
                      type="button"
                      onClick={handleGetViaWhatsApp}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-full text-xs font-medium text-gray-600 hover:text-gray-950 hover:bg-gray-100 transition-all cursor-pointer"
                    >
                      <span>Prefer bank transfer / WhatsApp? Order directly</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Security Badge */}
                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-gray-400 mt-3">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Secured by Paystack · Server-verified checkout</span>
                  </div>
                </div>

              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
