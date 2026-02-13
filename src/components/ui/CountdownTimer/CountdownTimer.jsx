"use client";

import { useState, useEffect } from "react";

function calculateTimeLeft(targetDate) {
  const now = new Date();
  const difference = targetDate - now;

  if (difference <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  return {
    days: Math.floor(difference / (1000 * 60 * 60 * 24)),
    hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((difference / (1000 * 60)) % 60),
    seconds: Math.floor((difference / 1000) % 60),
  };
}

function TimeUnit({ value, label, size }) {
  const valueClass = size === "small" ? "text-sm" : "text-2xl";
  const labelClass = size === "small" ? "text-[8px]" : "text-[10px]";
  return (
    <div className="flex flex-col items-center">
      <span className={`${valueClass} font-semibold text-ink tabular-nums`}>
        {String(value).padStart(2, "0")}
      </span>
      <span className={`${labelClass} text-slate uppercase tracking-wider`}>{label}</span>
    </div>
  );
}

function Separator({ size }) {
  const sepClass = size === "small" ? "text-sm" : "text-2xl";
  return <span className={`text-slate ${sepClass} mx-0.5`}>:</span>;
}

export default function CountdownTimer({ targetDate, className = "", variant = "default", size = "default" }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTimeLeft(targetDate));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft(targetDate));
    }, 1000);

    return () => clearInterval(timer);
  }, [targetDate]);

  // Prevent hydration mismatch by showing placeholder until mounted
  if (!mounted) {
    return (
      <span className={`inline-flex items-center gap-1 ${className}`}>
        <span className="tabular-nums">--:--:--:--</span>
      </span>
    );
  }

  if (variant === "compact") {
    return (
      <span className={`inline-flex items-center tabular-nums ${className}`}>
        {String(timeLeft.days).padStart(2, "0")}:
        {String(timeLeft.hours).padStart(2, "0")}:
        {String(timeLeft.minutes).padStart(2, "0")}:
        {String(timeLeft.seconds).padStart(2, "0")}
      </span>
    );
  }

  return (
    <div className={`inline-flex items-end gap-1 ${className}`}>
      <TimeUnit value={timeLeft.days} label="days" size={size} />
      <Separator size={size} />
      <TimeUnit value={timeLeft.hours} label="hrs" size={size} />
      <Separator size={size} />
      <TimeUnit value={timeLeft.minutes} label="min" size={size} />
      <Separator size={size} />
      <TimeUnit value={timeLeft.seconds} label="sec" size={size} />
    </div>
  );
}
