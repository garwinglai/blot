"use client";

import { useState, useEffect } from "react";

const AD_QUOTES = [
  { text: "Nobody reads ads — people read what interests them, and sometimes it's an ad.", author: "Howard Gossage" },
  { text: "The best ads don't feel like ads.", author: "Tom Fishburne" },
  { text: "Make it simple. Make it memorable. Make it inviting to look at.", author: "Leo Burnett" },
  { text: "Don't tell me how good you make it; tell me how good it makes me when I use it.", author: "Leo Burnett" },
  { text: "People don't buy what you do, they buy why you do it.", author: "Simon Sinek" },
  { text: "The consumer isn't a moron — she's your wife.", author: "David Ogilvy" },
  { text: "If it doesn't sell, it isn't creative.", author: "David Ogilvy" },
  { text: "You can't bore people into buying your product.", author: "David Ogilvy" },
  { text: "Stopping advertising to save money is like stopping your watch to save time.", author: "Henry Ford" },
  { text: "In advertising, not to be different is virtually suicidal.", author: "Bill Bernbach" },
  { text: "Good advertising does not just circulate information — it penetrates the public mind with desire.", author: "Leo Burnett" },
  { text: "The secret of all effective advertising is not the creation of new words, but putting old words in a new order.", author: "Leo Burnett" },
  { text: "Rules are what the artist breaks; the memorable never emerged from a formula.", author: "Bill Bernbach" },
  { text: "Your premium brand had better be delivering something special, or it's not going to get the business.", author: "Warren Buffett" },
  { text: "The aim of marketing is to know the customer so well the product sells itself.", author: "Peter Drucker" },
  { text: "A brand is no longer what we tell the consumer it is — it is what consumers tell each other it is.", author: "Scott Cook" },
  { text: "Content is fire; social media is gasoline.", author: "Jay Baer" },
  { text: "Great marketing only makes a bad product fail faster.", author: "David Ogilvy" },
];

export default function HomeAssetsPanelFooter() {
  const [quote, setQuote] = useState(null);

  useEffect(() => {
    setQuote(AD_QUOTES[Math.floor(Math.random() * AD_QUOTES.length)]);
  }, []);

  if (!quote) return null;

  return (
    <div className="shrink-0 select-none">
      <div className="py-2 flex items-center justify-center gap-1.5 text-[10px] text-slate/40">
        <img src="/blottie/tilting.png" alt="" className="h-4 w-4 object-contain opacity-40" />
        <span>Drag to upload</span>
      </div>
      <div className="px-3 pb-2 pt-1.5 border-t border-slate/10">
        <p className="text-[10px] text-slate/40 italic leading-snug">
          &ldquo;{quote.text}&rdquo;
        </p>
        <p className="text-[9px] text-slate/30 mt-0.5">— {quote.author}</p>
      </div>
    </div>
  );
}
