"use client";

import { useState } from "react";
import { XMarkIcon, CheckIcon } from "@heroicons/react/24/outline";

export default function UpgradeDrawer({ isOpen, onClose }) {
  const [isLoading, setIsLoading] = useState(false);

  const handleSubscribe = async () => {
    setIsLoading(true);

    try {
      const response = await fetch("/api/stripe/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create checkout session");
      }

      // Redirect to Stripe Checkout
      window.location.href = data.url;
    } catch (error) {
      console.error("Error:", error);
      alert(`Failed to start checkout: ${error.message}`);
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/20 backdrop-blur-sm z-40 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      {/* Drawer */}
      <div
        className={`fixed inset-y-0 right-0 w-1/2 bg-bg-light z-50 shadow-2xl transform transition-transform duration-300 ease-out overflow-y-auto ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="sticky top-0 bg-bg-light border-b border-neutral-dark/10 px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-medium text-bg-dark">Upgrade to Pro</h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-bg-dark/5 rounded-full transition-all duration-300"
            title="Close"
          >
            <XMarkIcon className="w-5 h-5 text-neutral-dark/60" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-6">
          {/* Pro Plan Card */}
          <div className="bg-white rounded-xl border border-neutral-dark/10 p-5 mb-6">
            <div className="flex items-baseline gap-2 mb-4">
              <span className="text-3xl font-light text-bg-dark">$28</span>
              <span className="text-sm text-neutral-dark/60">/month</span>
            </div>

            {/* Features List */}
            <div className="space-y-2 mb-6">
              <Feature text="1,000 free AI tokens/month" />
              <Feature text="$0.04 per token after limit" />
              <Feature text="Unlimited posts & campaigns" />
              <Feature text="Advanced analytics" />
              <Feature text="Priority support" />
            </div>

            {/* CTA Button */}
            <button
              onClick={handleSubscribe}
              disabled={isLoading}
              className="w-full py-2.5 bg-bg-dark text-white rounded-full text-sm font-medium hover:bg-bg-dark/90 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? "Redirecting to checkout..." : "Subscribe to Pro"}
            </button>
          </div>

          {/* Usage Billing Info */}
          <div className="bg-white/60 rounded-xl border border-neutral-dark/10 p-4 mb-6">
            <h4 className="text-xs font-medium text-bg-dark mb-2 uppercase tracking-wide">
              Usage Billing
            </h4>
            <div className="space-y-1.5 text-xs text-neutral-dark/80">
              <p>Base: $28/month with 1,000 free tokens</p>
              <p>Overage: $0.04 per additional token</p>
            </div>
          </div>

          {/* FAQ */}
          <div className="space-y-3">
            <h4 className="text-xs font-medium text-bg-dark uppercase tracking-wide">
              FAQ
            </h4>
            <FAQItem
              question="Can I cancel anytime?"
              answer="Yes, cancel anytime. Access continues until period ends."
            />
            <FAQItem
              question="What if I go over 1,000 tokens?"
              answer="$0.04 per token. Real-time tracking available."
            />
          </div>
        </div>
      </div>
    </>
  );
}

function Feature({ text }) {
  return (
    <div className="flex items-start gap-2">
      <CheckIcon className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
      <span className="text-xs text-bg-dark">{text}</span>
    </div>
  );
}

function FAQItem({ question, answer }) {
  return (
    <div className="pb-3 border-b border-neutral-dark/10 last:border-0 last:pb-0">
      <h5 className="text-xs font-medium text-bg-dark mb-1">{question}</h5>
      <p className="text-xs text-neutral-dark/70 leading-relaxed">{answer}</p>
    </div>
  );
}

