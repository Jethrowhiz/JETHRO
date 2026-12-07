import React, { useEffect, useRef, useState } from 'react';
import { X, Check, Loader2, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  initializeServerCheckout,
  redirectToPaystackCheckout,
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
  format?: string;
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
  const [name, setName] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [downloadToken, setDownloadToken] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const lastAutoVerifiedRef = useRef<string | null>(null);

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
      setErrorMsg(
        err.message || 'Could not verify payment. Please contact support with your reference.'
      );
    } finally {
      setIsPaying(false);
      setIsVerifying(false);
    }
  };

  useEffect(() => {
    if (
      isOpen &&
      initialReference &&
      !paymentSuccess &&
      !isVerifying &&
      lastAutoVerifiedRef.current !== initialReference
    ) {
      lastAutoVerifiedRef.current = initialReference;
      void verifyAndComplete(initialReference);
    }
  }, [isOpen, initialReference, paymentSuccess, isVerifying]);

  if (!ebook) return null;

  const handlePaystackPayment = async () => {
    setErrorMsg('');
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address to receive the e-book.');
      return;
    }

    setIsPaying(true);

    try {
      // Only send bookId, email, optional name, and bot-check fields to the server;
      // price & currency are resolved strictly server-side.
      const init = await initializeServerCheckout({
        bookId: ebook.id,
        email: email.trim(),
        name: name.trim() || undefined,
        website: honeypot,
      });

      redirectToPaystackCheckout(init.authorization_url || init.authorizationUrl);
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

  const handleResetAndClose = () => {
    lastAutoVerifiedRef.current = null;
    setPaymentSuccess(false);
    setEmailSent(false);
    setPaymentReference('');
    setDownloadToken('');
    setEmail('');
    setName('');
    setHoneypot('');
    setErrorMsg('');
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isPaying) {
      void handlePaystackPayment();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          {/* Dimmed Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleResetAndClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          {/* Compact White Checkout Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full max-w-[440px] bg-white rounded-[20px] p-5 sm:p-6 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.22)] border border-black/[0.05] my-auto"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[18px] font-semibold text-[#111827] tracking-[-0.01em]">
                {paymentSuccess
                  ? 'Order confirmed'
                  : isVerifying
                    ? 'Confirming payment'
                    : 'Checkout'}
              </h2>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-8 h-8 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#4B5563] hover:text-[#111827] flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4 stroke-[2]" />
              </button>
            </div>

            {isVerifying ? (
              /* Verifying Overlay State */
              <div className="py-10 text-center flex flex-col items-center">
                <Loader2 className="w-9 h-9 text-[#800000] animate-spin mb-4" />
                <p className="text-[15px] font-semibold text-[#111827] mb-1">
                  Verifying payment...
                </p>
                <p className="text-[13px] text-[#6B7280] max-w-xs">
                  Confirming your transaction directly with Paystack. Please wait a moment.
                </p>
              </div>
            ) : paymentSuccess ? (
              /* Verified Success State */
              <div className="py-4 text-center flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3.5">
                  <Check className="w-6 h-6 stroke-[2.5]" />
                </div>
                <p className="text-[16px] font-semibold text-[#111827] mb-1">
                  Payment verified
                </p>
                <p className="text-[12px] text-[#9CA3AF] font-mono mb-3">
                  Ref: {paymentReference}
                </p>
                <p className="text-[13px] text-[#6B7280] max-w-sm leading-relaxed mb-5">
                  Thank you! Your payment of{' '}
                  <span className="font-semibold text-[#111827]">{ebook.price}</span> for{' '}
                  <span className="font-semibold text-[#111827]">{ebook.title}</span> is verified.{' '}
                  {emailSent
                    ? `A copy has also been sent to ${email || 'your email'}.`
                    : 'Click below to download your PDF copy.'}
                </p>

                {errorMsg && (
                  <p className="text-[13px] text-red-600 mb-3 font-medium" role="alert">
                    {errorMsg}
                  </p>
                )}

                <div className="flex flex-col gap-2.5 w-full">
                  {downloadToken && (
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={handleSecureDownload}
                      className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-full text-[15px] font-bold bg-[#800000] hover:bg-[#660000] text-white transition-all cursor-pointer disabled:opacity-70"
                    >
                      {isDownloading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Preparing download link...</span>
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
                    className="w-full inline-flex items-center justify-center py-3 px-6 rounded-full text-[14px] font-medium bg-[#F3F4F6] text-[#111827] hover:bg-[#E5E7EB] transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              /* Checkout Purchase Form */
              <form onSubmit={handleFormSubmit} noValidate>
                {/* Book Information Card */}
                <div className="bg-[#F4F4F5] rounded-[14px] px-3.5 py-3 flex items-center justify-between gap-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-[8px] overflow-hidden flex-shrink-0 bg-gray-900 border border-black/10">
                      <img
                        src={ebook.coverImg}
                        alt={ebook.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-[#111827] truncate leading-snug">
                        {ebook.title}
                      </h3>
                      <p className="text-[13px] text-[#6B7280] leading-snug">
                        {ebook.format || 'E-book · PDF'}
                      </p>
                    </div>
                  </div>
                  <div className="text-[15px] font-semibold text-[#111827] flex-shrink-0 tabular-nums">
                    {ebook.price}
                  </div>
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

                {/* Customer Information Grouped Card */}
                <div className="bg-[#F4F4F5] rounded-[14px] mt-3.5 overflow-hidden divide-y divide-[#E5E7EB]">
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Email address"
                    required
                    className="w-full bg-transparent px-4 py-3.5 text-[15px] text-[#111827] placeholder-[#9CA3AF] focus:outline-none"
                  />
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name (optional)"
                    aria-label="Name (optional)"
                    className="w-full bg-transparent px-4 py-3.5 text-[15px] text-[#111827] placeholder-[#9CA3AF] focus:outline-none"
                  />
                </div>

                {/* Helper Text */}
                <p className="text-[12.5px] text-[#6B7280] mt-2.5 leading-snug">
                  Your download link and receipt go to this email.
                </p>

                {/* Inline Validation / Server Error */}
                {errorMsg && (
                  <p className="text-[13px] text-red-600 mt-2 font-medium" role="alert">
                    {errorMsg}
                  </p>
                )}

                {/* Full-Width Pill Payment Button */}
                <button
                  type="submit"
                  disabled={isPaying}
                  className="w-full mt-5 py-3.5 px-6 rounded-full text-[15px] font-bold bg-[#800000] hover:bg-[#660000] active:scale-[0.995] text-white transition-all cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2 shadow-sm"
                >
                  {isPaying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Initializing Checkout...</span>
                    </>
                  ) : (
                    <span>Pay {ebook.price}</span>
                  )}
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
