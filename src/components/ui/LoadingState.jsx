export default function LoadingState({ message = "Loading..." }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-light">
      <div className="text-lg font-light text-neutral-dark">{message}</div>
    </div>
  );
}
