"use client";

import { useState } from "react";
import { MapPinIcon, XMarkIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
  "VA","WA","WV","WI","WY","DC",
];

const STATE_NAMES = {
  AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",
  CO:"Colorado",CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",
  HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",
  KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",
  MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",
  NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",
  NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",
  OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",
  SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",
  VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",
  DC:"Washington DC",
};

/**
 * Geo targeting intake step.
 * US-only by default (one click). Option to narrow to specific states.
 */
export default function IntakeGeoCard({ previousData, onSelect, onPrev, onChatAbout, disabled }) {
  const [mode, setMode] = useState(previousData?.states?.length ? "states" : "nationwide");
  const [selectedStates, setSelectedStates] = useState(previousData?.states || []);
  const [search, setSearch] = useState("");

  const toggleState = (code) => {
    setSelectedStates((prev) =>
      prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]
    );
  };

  const handleContinue = () => {
    const states = mode === "states" ? selectedStates : [];
    const label = states.length ? states.join(", ") : "United States";
    onSelect({ country: "US", states, label });
  };

  const filtered = search
    ? US_STATES.filter((s) =>
        STATE_NAMES[s].toLowerCase().includes(search.toLowerCase()) || s.toLowerCase().includes(search.toLowerCase())
      )
    : US_STATES;

  return (
    <div className="space-y-3">
      {/* Mode selector */}
      <div className="flex gap-2">
        <ModeButton
          active={mode === "nationwide"}
          onClick={() => { setMode("nationwide"); setSelectedStates([]); }}
          disabled={disabled}
        >
          <MapPinIcon className="w-3.5 h-3.5" />
          All of the US
        </ModeButton>
        <ModeButton
          active={mode === "states"}
          onClick={() => setMode("states")}
          disabled={disabled}
        >
          Specific states
        </ModeButton>
      </div>

      {/* State picker */}
      {mode === "states" && (
        <div className="space-y-2">
          {selectedStates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedStates.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleState(s)}
                  disabled={disabled}
                  className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-plum/10 text-plum rounded-full hover:bg-plum/20 transition-colors"
                >
                  {s}
                  <XMarkIcon className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search states..."
            disabled={disabled}
            className="w-full px-3 py-1.5 text-[13px] rounded-md border border-slate/20 bg-paper text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
          />
          <div className="grid grid-cols-4 gap-1 max-h-[160px] overflow-y-auto">
            {filtered.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => toggleState(code)}
                disabled={disabled}
                className={`px-2 py-1 text-[11px] rounded transition-colors text-left ${
                  selectedStates.includes(code)
                    ? "bg-plum/15 text-plum font-medium"
                    : "text-ink/70 hover:bg-slate/10"
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueDisabled={mode === "states" && selectedStates.length === 0}
        disabled={disabled}
      />
    </div>
  );
}

function ModeButton({ active, onClick, disabled, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1.5 px-3 py-2 text-[13px] rounded-lg border transition-colors ${
        active
          ? "border-plum/30 bg-plum/8 text-plum font-medium"
          : "border-slate/15 text-ink/60 hover:border-slate/30"
      }`}
    >
      {children}
    </button>
  );
}
