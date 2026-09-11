"use client";

import { ComputerDesktopIcon, MoonIcon, SunIcon } from "@heroicons/react/24/outline";
import { useTheme } from "@/contexts/ThemeContext";

/**
 * The theme switch: three settings, not a toggle.
 *
 * A toggle labelled with the state it moves TO has to be read twice to be
 * understood, and it cannot express "follow my system" at all. Three segments
 * show all the settings at once and mark the one that is on, so there is
 * nothing to decode. System is the default, so it sits first.
 *
 * `mounted` gates it because the stored preference is only known on the client,
 * and a control that flips on hydration is a control nobody trusts.
 */
const OPTIONS = [
  { mode: "system", label: "System", icon: ComputerDesktopIcon },
  { mode: "light", label: "Light", icon: SunIcon },
  { mode: "dark", label: "Dark", icon: MoonIcon },
];

export default function ThemeChoice() {
  const { mode, mounted, setThemeMode } = useTheme();

  return (
    <div className="px-3 py-2">
      <p className="mb-1.5 text-[11px] text-slate">Theme</p>
      <div role="radiogroup" aria-label="Theme" className="flex gap-1">
        {OPTIONS.map(({ mode: value, label, icon: Icon }) => {
          const active = mounted && mode === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!mounted}
              onClick={() => setThemeMode(value)}
              className={`flex flex-1 flex-col items-center gap-1 rounded-lg border px-2 py-2 text-[11px] transition-colors disabled:opacity-50 ${
                active
                  ? "border-plum bg-plum/10 text-ink"
                  : "border-slate/20 text-slate hover:bg-slate/5"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
