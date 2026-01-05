"use client";

export default function ImageBlock({ content }) {
  const imageSrc = content.file?.url || content.external?.url;
  const imageCaption = content.caption?.[0]?.plain_text || "";

  return (
    <figure className="my-6">
      <img
        src={imageSrc}
        alt={imageCaption}
        className="w-full rounded-lg"
      />
      {imageCaption && (
        <figcaption className="text-center text-sm text-slate mt-2">
          {imageCaption}
        </figcaption>
      )}
    </figure>
  );
}
