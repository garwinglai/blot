export default function AuthDivider() {
  return (
    <div className="mt-6">
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-neutral-dark/20"></div>
        </div>
        <div className="relative flex justify-center text-sm">
          <span className="px-2 bg-bg-light text-neutral-dark font-light">Or</span>
        </div>
      </div>
    </div>
  );
}
