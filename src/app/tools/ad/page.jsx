import ToolPageBody from "@/components/features/tools/ToolPageBody";
import AdForm from "@/components/features/tools/AdForm";

export const metadata = {
  title: "Free ad analyzer | Blot",
  description:
    "Drop in a Meta ad and Blot judges the hook, the hierarchy and whether it survives a muted scroll, against what your business sells.",
};

export default function AdToolPage() {
  return (
    <ToolPageBody
      toolKey="ad"
      promise="Blot looks at your ad the way a feed does: on a phone, muted, in under two seconds."
    >
      <AdForm />
    </ToolPageBody>
  );
}
