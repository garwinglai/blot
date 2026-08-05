/**
 * Map the composer's selected image row onto the `productImages` payload the
 * chat stream route expects.
 *
 * The one rule worth a unit test: a REFERENCE image carries no asset id. Those
 * are competitor ads dragged in from the Research panel — stored for the model
 * to look at, deliberately never added to the user's library (see
 * /api/chat/reference-upload). Their row id is synthetic, so sending it as an
 * assetId would make the server accumulate a nonexistent asset into the
 * conversation's shared-asset set and then fail to resolve it. The url alone is
 * what the seed resolver and the image models consume.
 *
 * `isReference` also rides along as an explicit flag. The composer is the only
 * place that KNOWS this image is a competitor ad rather than the user's own
 * creative, and that fact has to survive into message history — otherwise a
 * later turn ("replicate it exactly") has two images and no way to tell which is
 * the ad and which is the product. Inferring it from the missing assetId would
 * work today but breaks the moment anything else omits one.
 *
 * @param {Array<{url: string, name?: string, id: string, isReference?: boolean}>} selected
 * @returns {Array<{url: string, imageName: string, assetId?: string, isReference?: true}>}
 */
export function buildProductImages(selected = []) {
  return (Array.isArray(selected) ? selected : []).map((i) => ({
    url: i.url,
    imageName: i.name || "Image",
    ...(i.isReference ? { isReference: true } : { assetId: i.id }),
  }));
}
