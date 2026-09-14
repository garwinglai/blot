/**
 * Shown when the prospects tables are not in the database yet. Names the
 * migration file to run instead of showing a runtime error.
 */
export default function ProspectsSetup({ file }) {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl text-ink mb-1">Prospects</h1>
      <p className="text-sm text-slate mb-6">One migration still needs running.</p>

      <div className="rounded-xl border border-slate/20 p-5">
        <p className="text-sm text-ink mb-3">
          The database is missing the tables this page reads. Paste this file into the
          Supabase SQL editor and run it:
        </p>
        <code className="block text-xs bg-coal/5 rounded-lg px-3 py-2 mb-4 break-all">{file}</code>
        <p className="text-xs text-slate">
          It only adds things. Your existing businesses are not touched, and they are
          moved into a list called &ldquo;First sweep&rdquo; so they stay visible here.
          Safe to run twice if you are unsure whether it went through.
        </p>
      </div>
    </div>
  );
}
