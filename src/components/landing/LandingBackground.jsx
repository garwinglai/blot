export default function LandingBackground() {
  return (
    <>
      {/* Subtle background pattern */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `radial-gradient(circle at 20px 20px, #2a2a2e 1px, transparent 1px)`,
          backgroundSize: "40px 40px",
        }}
      />

      {/* Organic background shapes */}
      <div className="absolute top-20 right-10 w-[500px] h-[500px] bg-primary/8 rounded-full blur-3xl" />
      <div className="absolute bottom-40 left-10 w-[400px] h-[400px] bg-accent/8 rounded-full blur-3xl" />
      <div className="absolute top-1/2 left-1/3 w-[300px] h-[300px] bg-neutral-dark/5 rounded-full blur-3xl" />
    </>
  );
}
