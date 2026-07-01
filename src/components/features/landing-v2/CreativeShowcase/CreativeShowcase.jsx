import ImageGenShowcase from "../MarketingTeam/ImageGenShowcase";

// Focused wow section: the image-gen showcase (product photo → ads).
export default function CreativeShowcaseV2() {
  return (
    <section className="relative z-20 bg-paper px-6 py-20 md:py-28 border-t border-slate/10">
      <div className="max-w-5xl mx-auto">
        <ImageGenShowcase />
      </div>
    </section>
  );
}
