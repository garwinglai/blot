"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useAuthRedirect } from "../hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import {
  ArrowRightIcon,
  SwatchIcon,
  ChatBubbleLeftRightIcon,
  RocketLaunchIcon,
  ArrowLongRightIcon,
  PencilSquareIcon,
  BoltIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";

export default function Home() {
  // Redirect authenticated users to campaigns
  const { isReady, isAuthenticated } = useAuthRedirect("/campaigns/create");

  // If user is authenticated, they will be redirected by useAuthRedirect
  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to campaigns...</div>
      </div>
    );
  }

  if (!isReady) {
    return <LoadingSpinner />;
  }

  return (
    <div className="min-h-screen bg-bg-light relative overflow-hidden">
      {/* Subtle background pattern */}
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: `radial-gradient(circle at 20px 20px, #2a2a2e 1px, transparent 1px)`,
        backgroundSize: '40px 40px'
      }}></div>

      {/* Organic background shapes */}
      <div className="absolute top-20 right-10 w-[500px] h-[500px] bg-primary/8 rounded-full blur-3xl"></div>
      <div className="absolute bottom-40 left-10 w-[400px] h-[400px] bg-accent/8 rounded-full blur-3xl"></div>
      <div className="absolute top-1/2 left-1/3 w-[300px] h-[300px] bg-neutral-dark/5 rounded-full blur-3xl"></div>

      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-bg-dark">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <Image
            src="/logo/lumi_secondary_logo_and_wordmark.png"
            alt="Lumi"
            width={70}
            height={70}
            priority
          />
          <div className="flex items-center gap-6">
            <Link
              href="/sign-in"
              className="text-xs font-light text-neutral-light hover:text-white transition-colors duration-300"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="px-5 py-2 bg-white text-bg-dark rounded-xl text-xs font-medium hover:bg-white/90 transition-all duration-300"
            >
              Get started
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-40 pb-24 px-6 relative z-10">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight leading-tight">
            One prompt.
          </h1>
          <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold text-bg-dark tracking-tight mb-4 leading-tight">
            Curated ads everywhere.
          </h1>

          <p className="text-base text-neutral-dark font-light leading-relaxed mb-6 max-w-2xl">
            AI that helps you create clear, on-brand ads — simply, calmly, and without the noise.
          </p>

          <Link
            href="/sign-up"
            className="inline-flex items-center gap-2 px-6 py-3 bg-bg-dark text-bg-light rounded-xl text-sm font-medium hover:bg-bg-dark/90 transition-all duration-300 group"
          >
            Start creating
            <ArrowRightIcon className="w-4 h-4 text-bg-light group-hover:translate-x-1 transition-transform duration-300" />
          </Link>
        </div>
      </section>

      {/* How it Works Flow */}
      <section className="py-24 px-6 relative z-10">
        <div className="max-w-6xl mx-auto">
          <div className="relative">
            {/* Connecting line with animated dots */}
            <div className="hidden md:block absolute top-12 left-[16.67%] right-[16.67%] h-[2px] bg-neutral-dark/20">
              {/* Animated dots moving along the line */}
              <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 bg-primary rounded-full animate-[slideRight_16s_ease-in-out_infinite]"></div>
              <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 bg-accent rounded-full animate-[slideRight_16s_ease-in-out_infinite_5s]"></div>
            </div>

            <div className="flex flex-col md:flex-row items-start justify-between gap-10 md:gap-2 relative">
              {/* Step 1 - Chat Bubble Prompt */}
              <div className="flex-1 flex flex-col items-center relative z-10">
                <div className="relative mb-12 h-24 flex items-center">
                  {/* Chat bubble shape - just dots */}
                  <div className="relative bg-bg-light border-2 border-bg-dark rounded-xl rounded-bl-none px-8 py-4 w-32">
                    {/* Typing indicator */}
                    <div className="flex gap-1.5">
                      <div className="w-2 h-2 bg-bg-dark rounded-full"></div>
                      <div className="w-2 h-2 bg-bg-dark rounded-full"></div>
                      <div className="w-2 h-2 bg-bg-dark rounded-full"></div>
                    </div>
                  </div>
                </div>
                <div className="text-center">
                  <h3 className="text-lg font-medium text-bg-dark mb-2">
                    Describe your campaign
                  </h3>
                  <p className="text-sm text-neutral-dark font-light leading-relaxed max-w-[200px]">
                    One clear prompt. Tell us what you want to achieve.
                  </p>
                </div>
              </div>

              {/* Step 2 - Animated Logo */}
              <div className="flex-1 flex flex-col items-center relative z-10">
                <div className="relative mb-12 h-24 flex items-center justify-center overflow-visible">
                  {/* Lumi Logo with animated center */}
                  <svg
                    viewBox="0 0 1058 1379"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-32 h-auto"
                  >
                    {/* Animated center circle */}
                    <path
                      d="M919.655 634.207C1016.02 908.791 919.655 1089.82 665.765 1162.68C434.154 1229.15 213.116 1124.83 137.292 908.791C50.4522 661.356 175.138 456.142 391.181 380.317C641.441 292.484 843.831 418.163 919.655 634.207Z"
                      fill="#C41E3A"
                      className="origin-center"
                      style={{
                        transformOrigin: '528px 771px',
                        animation: 'logoAnimation 30s ease-in-out infinite'
                      }}
                    />
                    <path d="M298.282 182.408C291.783 51.4084 398.484 -5.4415 531.587 0.408203C667.282 6.37185 752.782 44.8696 759.127 159.241C763.996 247.027 657.254 318.073 531.587 318.073C405.92 318.073 298.282 270.129 298.282 182.408ZM531.586 90.2744C477.02 90.2744 442.787 99.5718 442.787 153.909C442.787 191.998 477.02 228.207 531.586 228.207C586.152 228.207 624.99 218.573 630.387 159.241C635.783 99.9092 586.152 90.2744 531.586 90.2744Z" fill="#8A0C1C"/>
                    <path d="M167.806 187.433C169.664 173.88 180.935 164.06 194.615 164.095C316.574 164.411 876.254 166.152 886.5 171.497C898 177.497 902 200.498 902.5 208.499C902.823 213.673 904.401 256.488 905.476 286.094C906.043 301.719 893.924 314.747 878.291 315.039C745.9 317.509 191.75 327.094 171.317 314.865C154.168 304.602 162.358 227.179 167.806 187.433Z" fill="#8A0C1C"/>
                    <path d="M158.707 1250.87C159.323 1235.15 172.106 1223.08 187.836 1223.14C319.514 1223.65 877.504 1226.43 889.578 1236.9C899.048 1245.12 900.181 1307.35 899.98 1344.94C899.894 1360.96 887.114 1373.75 871.093 1374C739.16 1376.03 192.347 1383.63 172.652 1370.57C156.807 1360.07 157.148 1290.63 158.707 1250.87Z" fill="#8A0C1C"/>
                  </svg>
                </div>
                <div className="text-center">
                  <h3 className="text-lg font-medium text-bg-dark mb-2">
                    We create & publish
                  </h3>
                  <p className="text-sm text-neutral-dark font-light leading-relaxed max-w-[200px]">
                    Assets generated and posted directly to your platforms.
                  </p>
                </div>
              </div>

              {/* Step 3 - Optimization Icon */}
              <div className="flex-1 flex flex-col items-center relative z-10">
                <div className="relative mb-12 h-24 flex items-center">
                  {/* Upward trending icon */}
                  <div className="relative bg-bg-light border-2 border-bg-dark rounded-xl px-8 py-4">
                    <svg className="w-12 h-12 text-bg-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      {/* Upward trending line */}
                      <path d="M3 17L9 11L13 15L21 7" strokeLinecap="round" strokeLinejoin="round"/>
                      {/* Arrow head - fixed */}
                      <path d="M16 12L21 7L16 7" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                </div>
                <div className="text-center">
                  <h3 className="text-lg font-medium text-bg-dark mb-2">
                    Optimized 24/7
                  </h3>
                  <p className="text-sm text-neutral-dark font-light leading-relaxed max-w-[200px]">
                    Continuous performance improvement around the clock.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <style jsx>{`
          @keyframes slideRight {
            0% {
              left: 0%;
              opacity: 0;
            }
            5% {
              opacity: 1;
            }
            95% {
              opacity: 1;
            }
            100% {
              left: 100%;
              opacity: 0;
            }
          }

          @keyframes logoAnimation {
            0% {
              transform: rotate(0deg) scale(0.8);
            }
            5% {
              transform: rotate(54deg) scale(1.2);
            }
            10% {
              transform: rotate(108deg) scale(0.8);
            }
            15% {
              transform: rotate(162deg) scale(1.2);
            }
            20% {
              transform: rotate(216deg) scale(0.8);
            }
            25% {
              transform: rotate(270deg) scale(1.2);
            }
            30% {
              transform: rotate(324deg) scale(0.8);
            }
            35% {
              transform: rotate(378deg) scale(1.2);
            }
            40% {
              transform: rotate(432deg) scale(0.8);
            }
            45% {
              transform: rotate(486deg) scale(1.2);
            }
            50% {
              transform: rotate(540deg) scale(0.8);
            }
            55% {
              transform: rotate(594deg) scale(1.2);
            }
            60% {
              transform: rotate(648deg) scale(0.8);
            }
            65% {
              transform: rotate(702deg) scale(1.2);
            }
            70% {
              transform: rotate(756deg) scale(0.8);
            }
            75% {
              transform: rotate(810deg) scale(1.2);
            }
            80% {
              transform: rotate(864deg) scale(0.8);
            }
            85% {
              transform: rotate(918deg) scale(1.2);
            }
            90% {
              transform: rotate(972deg) scale(0.8);
            }
            95% {
              transform: rotate(1026deg) scale(1.2);
            }
            100% {
              transform: rotate(1080deg) scale(0.8);
            }
          }

          @keyframes growHeight {
            0%, 100% {
              transform: scaleY(0.8);
            }
            50% {
              transform: scaleY(1);
            }
          }
        `}</style>
      </section>

      {/* Integration Platforms Ribbon */}
      <section className="py-12 px-6 relative z-10">
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-col items-center gap-6">
            <p className="text-sm text-neutral-dark/70 font-light tracking-wide">
              Connected with what you use, with more coming soon.
            </p>
            <div className="flex items-center justify-center gap-12 flex-wrap">
              <Image
                src="/integrations/x.png"
                alt="X"
                width={48}
                height={48}
                className="opacity-40 hover:opacity-70 transition-opacity duration-300 grayscale"
              />
              <Image
                src="/integrations/meta.png"
                alt="Meta"
                width={48}
                height={48}
                className="opacity-40 hover:opacity-70 transition-opacity duration-300 grayscale"
              />
              <Image
                src="/integrations/instagram.png"
                alt="Instagram"
                width={48}
                height={48}
                className="opacity-40 hover:opacity-70 transition-opacity duration-300 grayscale"
              />
              <Image
                src="/integrations/figma.png"
                alt="Figma"
                width={48}
                height={48}
                className="opacity-40 hover:opacity-70 transition-opacity duration-300 grayscale"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Philosophy Section */}
      <section className="py-24 px-6 relative z-10">
        <div className="max-w-4xl mx-auto">
          <div className="grid md:grid-cols-2 gap-x-20">
            <div className="space-y-4">
              <SwatchIcon className="w-6 h-6 text-bg-dark mb-4" />
              <h3 className="text-base font-medium text-bg-dark">
                Creative direction, not content factory
              </h3>
              <p className="text-sm text-neutral-dark font-light leading-relaxed">
                Every campaign is crafted with your brand's aesthetic and voice. We prioritize taste and intention over volume.
              </p>
            </div>

            <div className="space-y-4">
              <div className="w-6 h-6 mb-4">
                <div className="w-6 h-6 border-2 border-bg-dark rounded-lg"></div>
              </div>
              <h3 className="text-base font-medium text-bg-dark">
                Clear aesthetic
              </h3>
              <p className="text-sm text-neutral-dark font-light leading-relaxed">
                Define your visual identity once. Lumi ensures every ad, post, and campaign stays on-brand.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Simple by design Section */}
      <section className="py-24 px-6 relative z-10">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-2xl font-light text-bg-dark mb-12 text-center">
            Simple by design
          </h2>

          <div className="space-y-12">
            <div className="flex gap-6 items-start">
              <div className="flex-shrink-0 w-8 h-8 bg-bg-dark text-white rounded-xl flex items-center justify-center text-xs font-medium">
                1
              </div>
              <div>
                <h3 className="text-base font-medium text-bg-dark mb-2">
                  Define your brand
                </h3>
                <p className="text-sm text-neutral-dark font-light leading-relaxed">
                  Tell Lumi about your colors, voice, and aesthetic. Upload your assets. Set your guidelines.
                </p>
              </div>
            </div>

            <div className="flex gap-6 items-start">
              <div className="flex-shrink-0 w-8 h-8 bg-bg-dark text-white rounded-xl flex items-center justify-center text-xs font-medium">
                2
              </div>
              <div>
                <h3 className="text-base font-medium text-bg-dark mb-2">
                  Describe your campaign
                </h3>
                <p className="text-sm text-neutral-dark font-light leading-relaxed">
                  One clear prompt. What you want to say, who you're speaking to, and where it should run.
                </p>
              </div>
            </div>

            <div className="flex gap-6 items-start">
              <div className="flex-shrink-0 w-8 h-8 bg-bg-dark text-white rounded-xl flex items-center justify-center text-xs font-medium">
                3
              </div>
              <div>
                <h3 className="text-base font-medium text-bg-dark mb-2">
                  Launch everywhere
                </h3>
                <p className="text-sm text-neutral-dark font-light leading-relaxed">
                  Lumi creates platform-specific ads that feel native and on-brand. X, Instagram, Meta—all from one place.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 px-6 border-t border-neutral-dark/10 relative z-10">
        <div className="max-w-4xl mx-auto text-center">
          <Image
            src="/logo/lumi_primary_logo_and_wordmark.png"
            alt="Lumi"
            width={50}
            height={50}
            className="mx-auto mb-4"
          />
          <div className="text-xs text-neutral-dark/60 font-light">
            © {new Date().getFullYear()} Lumi. Marketing with taste.
          </div>
        </div>
      </footer>
    </div>
  );
}
