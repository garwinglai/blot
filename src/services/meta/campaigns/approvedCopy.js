/**
 * What the owner is told when a campaign's ads clear Meta review. Live and
 * approved-but-paused are different news: one is "it's spending", the other is
 * "it's ready when you are", and saying "live" about a paused campaign would send
 * them to check spend that isn't there. Pure.
 *
 * `body` is the bell's line. `emailBody` stands alone, since the email is read
 * away from Blot with no campaign page beside it.
 */
export function approvedCopy(campaignName, live) {
  const name = `"${campaignName}"`;
  if (live) {
    return {
      title: "Your ads are live on Meta",
      body: `Meta approved your ads for ${name}, and they're running now.`,
      emailBody: `Meta finished reviewing your ads for ${name} and approved them. They're running now. `
        + "Blot is watching how they do, and the first useful numbers usually show up within a day or two.",
    };
  }
  return {
    title: "Your ads passed Meta review",
    body: `Meta approved your ads for ${name}. They're paused until you turn the campaign on.`,
    emailBody: `Meta finished reviewing your ads for ${name} and approved them. They're paused, so nothing is spending yet. `
      + "Turn the campaign on in Blot when you're ready to go live.",
  };
}
