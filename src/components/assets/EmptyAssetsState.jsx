export default function EmptyAssetsState({ message = "No assets found" }) {
  return (
    <div className="text-center py-12">
      <p className="text-neutral-dark font-light">{message}</p>
    </div>
  );
}
