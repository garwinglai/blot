"use client";

import { useState } from "react";
import { XMarkIcon, CheckIcon } from "@heroicons/react/24/outline";
import {
  PLAN_LIMITS,
  PLAN_PRICES,
  PLAN_NAMES,
  PLAN_DESCRIPTIONS,
  PLAN_FEATURES,
  PAID_PLANS,
} from "@/constants/plans";

export default function UpgradeDrawer({ isOpen, onClose, currentPlan }) {
  const [isLoading, setIsLoading] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);

  const handleSubscribe = async (plan) => {
    setIsLoading(true);
    setSelectedPlan(plan);

    try {
      const response = await fetch("/api/stripe/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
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
      setSelectedPlan(null);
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
          <h2 className="text-lg font-medium text-bg-dark">Upgrade Plan</h2>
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
          <h3 className="text-lg font-medium text-bg-dark mb-6">
            Choose Your Plan
          </h3>

          {/* Plans Grid */}
          <div className="grid grid-cols-1 gap-4 mb-6">
            {PAID_PLANS.map((plan) => {
              const isCurrentPlan = currentPlan?.toLowerCase() === plan;
              const isSelected = selectedPlan === plan;

              return (
                <div
                  key={plan}
                  className={`border-2 rounded-xl p-5 transition-all ${
                    isCurrentPlan
                      ? "border-primary bg-primary/5"
                      : "border-neutral-dark/10 hover:border-primary/50 bg-white"
                  } ${isSelected ? "opacity-50" : ""}`}
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <h4 className="text-lg font-medium text-bg-dark mb-1">
                        {PLAN_NAMES[plan]}
                      </h4>
                      <p className="text-sm text-neutral-dark/60 mb-3">
                        {PLAN_DESCRIPTIONS[plan]}
                      </p>
                      <div className="space-y-1.5">
                        {PLAN_FEATURES[plan].map((feature, index) => (
                          <div key={index} className="flex items-start gap-2">
                            <CheckIcon className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                            <span className="text-xs text-bg-dark">{feature}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="text-right ml-4">
                      <div className="text-2xl font-light text-bg-dark mb-1">
                        ${PLAN_PRICES[plan]}
                      </div>
                      <div className="text-xs text-neutral-dark/60">/month</div>
                    </div>
                  </div>

                  <button
                    onClick={() => handleSubscribe(plan)}
                    disabled={isCurrentPlan || isLoading}
                    className={`w-full py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isCurrentPlan
                        ? "bg-gray-200 text-gray-500 cursor-not-allowed"
                        : "bg-primary text-white hover:bg-primary-light"
                    } ${isLoading && isSelected ? "opacity-50" : ""}`}
                  >
                    {isCurrentPlan
                      ? "Current Plan"
                      : isLoading && isSelected
                      ? "Processing..."
                      : "Subscribe"}
                  </button>
                </div>
              );
            })}
          </div>

          {/* FAQ */}
          <div className="space-y-3 border-t border-neutral-dark/10 pt-6">
            <h4 className="text-xs font-medium text-bg-dark uppercase tracking-wide">
              FAQ
            </h4>
            <FAQItem
              question="Can I cancel anytime?"
              answer="Yes, cancel anytime. Access continues until period ends."
            />
            <FAQItem
              question="What happens if I exceed my token limit?"
              answer="Your account will be paused. Upgrade to a higher tier to continue using Blot."
            />
            <FAQItem
              question="Can I change plans later?"
              answer="Yes, you can upgrade or downgrade at any time. Changes take effect immediately."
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

