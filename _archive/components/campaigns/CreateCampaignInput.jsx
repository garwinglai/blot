import { ArrowUpIcon } from "@heroicons/react/24/outline";

export default function CreateCampaignInput({
  inputValue,
  setInputValue,
  isSubmitting,
  isAnimating,
  handleKeyDown,
  handleSubmit,
}) {
  return (
    <form
      onSubmit={handleSubmit}
      className={`animate-[fadeIn_1s_ease-in-out] ${
        isAnimating ? "animate-[fadeOut_0.5s_ease-in-out_forwards]" : ""
      }`}
    >
      <div className="relative bg-white/60 border border-neutral-dark/10 rounded-3xl focus-within:bg-white transition-colors duration-300 p-4">
        <div className="flex items-end gap-3">
          <textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={(e) => {
              e.target.style.height = "auto";
              e.target.style.height = e.target.scrollHeight + "px";
            }}
            placeholder="How can I help you today?"
            className="flex-1 p-0 resize-none focus:outline-none bg-transparent text-bg-dark placeholder:text-neutral-dark/50 font-light leading-relaxed overflow-hidden max-h-32"
            rows={1}
          />
          <button
            type="submit"
            disabled={!inputValue.trim() || isSubmitting}
            className="flex-shrink-0 w-8 h-8 bg-bg-dark text-white rounded-xl hover:bg-bg-dark/80 disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center"
          >
            {isSubmitting ? (
              <svg
                className="animate-spin h-4 w-4 text-white"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                ></circle>
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
            ) : (
              <ArrowUpIcon className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes fadeOut {
          from {
            opacity: 1;
          }
          to {
            opacity: 0;
          }
        }
      `}</style>
    </form>
  );
}
