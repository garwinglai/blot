export default function SignupForm({
  email,
  setEmail,
  password,
  setPassword,
  confirmPassword,
  setConfirmPassword,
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
        <label htmlFor="password" className="block text-sm font-light text-bg-dark mb-2">
          Password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
        />
        <p className="mt-2 text-xs text-neutral-dark font-light">
          Must be at least 8 characters with letters and numbers
        </p>
      </div>

      <div>
        <label
          htmlFor="confirmPassword"
          className="block text-sm font-light text-bg-dark mb-2"
        >
          Confirm password
        </label>
        <input
          id="confirmPassword"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          minLength={8}
          className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-bg-dark text-bg-light py-3 rounded-xl font-medium hover:bg-bg-dark/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
      >
        {loading ? "Signing up..." : "Sign up"}
      </button>
    </form>
  );
}
