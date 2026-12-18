import React, { useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { Projects } from './components/Projects';
import { Experience } from './components/Experience';
import { Skills } from './components/Skills';
import { About } from './components/About';
import { Ebooks } from './components/Ebooks';
import { Contact } from './components/Contact';
import { Footer } from './components/Footer';
import { ProjectModal } from './components/Modals/ProjectModal';
import { SuccessModal } from './components/Modals/SuccessModal';
import { HireModal } from './components/Modals/HireModal';
import { EbookModal, Ebook } from './components/Modals/EbookModal';
import { AelaChat } from './components/AelaChat';
import { ebooksData } from './data/ebooksData';
import { extractCallbackReference } from './utils/paystack';
import { Project } from './types';
import { Info } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { MotionConfig } from 'framer-motion';

export const App: React.FC = () => {
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [projectModalTab, setProjectModalTab] = useState<'preview' | 'code'>('preview');
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [selectedEbook, setSelectedEbook] = useState<Ebook | null>(null);
  const [ebookModalOpen, setEbookModalOpen] = useState(false);
  const [ebookVerifyRef, setEbookVerifyRef] = useState<string | undefined>(undefined);
  const [successModalOpen, setSuccessModalOpen] = useState(false);
  const [successSender, setSuccessSender] = useState('');
  const [successChannel, setSuccessChannel] = useState('Email');
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    const ref = extractCallbackReference(window.location.search);
    if (ref && ebooksData.length > 0) {
      setSelectedEbook(ebooksData[0]);
      setEbookVerifyRef(ref);
      setEbookModalOpen(true);
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);
    }
  }, []);

  const showToast = (message: string) => {
    setToastMessage(message);
    setToastVisible(true);
    setTimeout(() => {
      setToastVisible(false);
    }, 3200);
  };

  const handleOpenPreview = (project: Project) => {
    setSelectedProject(project);
    setProjectModalTab('preview');
    setProjectModalOpen(true);
  };

  const handleOpenCode = (project: Project) => {
    setSelectedProject(project);
    setProjectModalTab('code');
    setProjectModalOpen(true);
  };

  const handleOpenEbook = (ebook: Ebook) => {
    setSelectedEbook(ebook);
    setEbookModalOpen(true);
  };

  const handleContactSuccess = (name: string, channel: string = 'Email') => {
    setSuccessSender(name);
    setSuccessChannel(channel);
    setSuccessModalOpen(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-white text-[#0F172A] flex flex-col">
        <Navbar onOpenHire={() => setHireModalOpen(true)} />

        <main id="main-content" className="flex-1 pt-14 sm:pt-16">
          <Hero onOpenHire={() => setHireModalOpen(true)} />
          <Projects onOpenPreview={handleOpenPreview} onOpenCode={handleOpenCode} />
          <Experience />
          <Skills />
          <About />
          <Ebooks onOpenEbook={handleOpenEbook} />
          <Contact onSuccess={handleContactSuccess} onShowToast={showToast} />
        </main>

        <Footer />

        <ProjectModal
          isOpen={projectModalOpen}
          project={selectedProject}
          initialTab={projectModalTab}
          onClose={() => setProjectModalOpen(false)}
          onOpenHire={() => setHireModalOpen(true)}
        />

        <HireModal
          isOpen={hireModalOpen}
          onClose={() => setHireModalOpen(false)}
          onSuccess={handleContactSuccess}
        />

        <EbookModal
          isOpen={ebookModalOpen}
          ebook={selectedEbook}
          initialReference={ebookVerifyRef}
          onClose={() => {
            setEbookModalOpen(false);
            setEbookVerifyRef(undefined);
          }}
        />

        <SuccessModal
          isOpen={successModalOpen}
          senderName={successSender}
          reachChannel={successChannel}
          onClose={() => setSuccessModalOpen(false)}
        />

        {toastVisible && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 left-4 sm:left-6 max-w-sm z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#0F172A] text-white shadow-xl border border-slate-700"
          >
            <Info className="w-4 h-4 text-[#8B1E13] flex-shrink-0" />
            <span className="text-xs sm:text-sm font-medium">{toastMessage}</span>
          </div>
        )}

        <AelaChat onOpenHire={() => setHireModalOpen(true)} />
        <Analytics />
      </div>
    </MotionConfig>
  );
};

export default App;
