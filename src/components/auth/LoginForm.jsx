import Link from "next/link";

export default function LoginForm({
  email,
  setEmail,
  password,
  setPassword,
  loading,
  onSubmit,
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="email" className="block text-sm font-light text-bg-dark mb-2">
          Email
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <label htmlFor="password" className="block text-sm font-light text-bg-dark">
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs text-neutral-dark hover:text-bg-dark transition-colors"
          >
            Forgot password?
          </Link>
        </div>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-bg-dark text-bg-light py-3 rounded-xl font-medium hover:bg-bg-dark/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
      >
        {loading ? "Logging in..." : "Log in"}
      </button>
    </form>
  );
}
