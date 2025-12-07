"use client";

import { useState } from "react";
import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import TopNav from "@/components/landing/TopNav";
import Hero from "@/components/landing/Hero";
import ChatDemo from "@/components/landing/ChatDemo";
import Footer from "@/components/landing/Footer";
import WaitlistModal from "@/components/landing/WaitlistModal";

export default function Home() {
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to campaigns...</div>
      </div>
    );
  }

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <>
      <TopNav onOpenWaitlist={() => setIsModalOpen(true)} />

      <div className="bg-paper">
        <div className="flex flex-col justify-center" style={{ minHeight: '80vh' }}>
          <Hero onOpenWaitlist={() => setIsModalOpen(true)} />
          <ChatDemo />
        </div>
        <Footer />
      </div>

      <WaitlistModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </>
  );
}
