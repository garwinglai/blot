import { WORDMARK_DATA_URI } from "./wordmarkDataUri";
import { SAND, INK, SLATE, GradientBar } from "./tokens";

/**
 * The centred variant, for a page whose whole reason for being forwarded is one
 * specific claim.
 *
 * ⚠️ USE IT ONLY FOR A PAGE MAKING A SPECIFIC CLAIM, not to restate the brand:
 * AgencyCard is the right card almost everywhere, and a site whose every share
 * looks different has no share identity at all. /apply uses this because
 * "$3,000 a month of ad spend" is the entire reason anyone forwards that link,
 * and the default card buries it.
 */
export function ClaimCard({ headline, sub }) {
  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: SAND,
        position: "relative",
      }}
    >
      <img src={WORDMARK_DATA_URI} width={340} height={105} alt="Blot" />
      <div
        style={{
          display: "flex",
          marginTop: 40,
          fontSize: 62,
          lineHeight: 1.15,
          color: INK,
          letterSpacing: "-0.02em",
          textAlign: "center",
          maxWidth: 940,
        }}
      >
        {headline}
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 24,
          fontSize: 30,
          color: SLATE,
          letterSpacing: "-0.01em",
          textAlign: "center",
          maxWidth: 900,
        }}
      >
        {sub}
      </div>
      <GradientBar />
    </div>
  );
}
