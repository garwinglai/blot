"use client";

import { SkeletonBar as Bar, SkeletonBlock as Block } from "@/components/ui";

// The local Bar/Block were `bg-silver/*`; every other panel's placeholders are
// `bg-slate/*`, so side by side the brand kit's read a shade off. Same shapes,
// the shared fill.

function Divider() {
  return (
    <div className="flex justify-center my-10">
      <div className="w-8 border-t border-silver/20" />
    </div>
  );
}

function BrandInfoSkeleton() {
  return (
    <>
      <div className="space-y-3">
        <Bar className="h-3 w-24" />
        <Bar className="h-4 w-2/3" />
        <Bar className="h-3 w-32 mt-4" />
        <Bar className="h-12 w-full" />
      </div>
      <div className="mt-8 pt-6 border-t border-silver/30">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <Bar className="h-3 w-16 mb-3" />
            <Block className="h-24 w-full" />
          </div>
          <div>
            <Bar className="h-3 w-20 mb-3" />
            <div className="grid grid-cols-3 gap-2">
              <Block className="h-20" />
              <Block className="h-20" />
              <Block className="h-20" />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-8 pt-6 border-t border-silver/30 space-y-3">
        <Bar className="h-3 w-28" />
        <Bar className="h-4 w-3/4" />
        <Bar className="h-4 w-1/2" />
      </div>
    </>
  );
}

function ColorsSkeleton() {
  return (
    <div className="flex flex-wrap gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="bg-slate/10 rounded-full w-12 h-12 animate-pulse" />
      ))}
    </div>
  );
}

function TypographySkeleton() {
  return (
    <div className="space-y-3">
      <Bar className="h-6 w-1/3" />
      <Bar className="h-4 w-1/2" />
    </div>
  );
}

function VoiceSkeleton() {
  return (
    <div className="space-y-2">
      <Bar className="h-3 w-full" />
      <Bar className="h-3 w-11/12" />
      <Bar className="h-3 w-3/4" />
    </div>
  );
}

export default function BrandKitSkeleton() {
  return (
    <>
      <BrandInfoSkeleton />
      <Divider />
      <div>
        <Bar className="h-5 w-32 mb-4" />
        <ColorsSkeleton />
      </div>
      <Divider />
      <div>
        <Bar className="h-5 w-36 mb-4" />
        <TypographySkeleton />
      </div>
      <Divider />
      <div>
        <Bar className="h-5 w-28 mb-4" />
        <VoiceSkeleton />
      </div>
    </>
  );
}
