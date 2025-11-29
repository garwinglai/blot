"use client";

import Image from "next/image";
import { useState } from "react";

export default function Hero() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [showForm, setShowForm] = useState(false);

  const buttonStyle = {
    background:
      "linear-gradient(45deg, #9B86BD, #E8B4F0, #9B86BD, #B8A4D6, #DDA8E8, #9B86BD)",
    backgroundSize: "300% 300%",
    animation: "shimmer 8s ease infinite",
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage({ type: "", text: "" });

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: "success",
          text: "Successfully joined the waitlist! Check email.",
        });
        setEmail("");
      } else {
        setMessage({
          type: "error",
          text: data.error || "Something went wrong",
        });
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: "Failed to submit. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="pt-40 pb-8 px-6 relative z-10">
      <style
        dangerouslySetInnerHTML={{
          __html: `
          @keyframes shimmer {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
          }
        `,
        }}
      />
      <div className="max-w-4xl mx-auto">
        <div className="flex items-baseline gap-3 sm:gap-6">
          <h1 className="text-[clamp(2rem,8vw,4.5rem)] sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight leading-tight">
            One prompt,
            <br />
            curated ads everywhere.
          </h1>
        </div>

        {/* Blot Trail logo at the bottom */}
        <div className="mt-8 flex justify-center">
          <Image
            src="/logo/Blot_Trail.png"
            alt="Blot"
            width={1585}
            height={182}
            quality={100}
            className="h-12 w-auto max-w-full object-contain"
          />
        </div>

        <p className="text-base text-neutral-dark font-light leading-relaxed max-w-2xl">
          <br />
          Your full-stack AI growth assistant - Blot researches your market, finds leads, creates
          content, runs campaigns, and tells you how to grow.
        </p>

        <div className="mt-6">
          {/* {!showForm ? (
            <button
              onClick={() => setShowForm(true)}
              style={buttonStyle}
              className="px-8 py-3 text-white font-medium rounded-lg transition-all duration-300 hover:scale-105"
            >
              Join Waitlist
            </button>
          ) : 
          ) : ( */}
          {message.type === "success" ? (
            <p className="text-sm font-medium" style={{ color: "#9B86BD" }}>
              {message.text}
            </p>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-3 max-w-md"
            >
              <div className="flex gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  required
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-3 border border-neutral-dark/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-bg-dark/50 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={buttonStyle}
                  className="px-6 py-3 text-white font-medium rounded-lg transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
                >
                  {isSubmitting ? "Joining..." : "Join Waitlist"}
                </button>
              </div>
              {message.type === "error" && (
                <p
                  className="text-sm"
                  style={{
                    color: message.text.includes("already on the waitlist")
                      ? "#9B86BD"
                      : "#dc2626",
                  }}
                >
                  {message.text}
                </p>
              )}
            </form>
          )}
        </div>

        <p
          className="text-base font-light leading-relaxed max-w-2xl mt-4"
          style={{ color: "#9B86BD" }}
        >
          Launching in January 2026.
        </p>
      </div>
    </section>
  );
}
