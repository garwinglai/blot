"use client";

export default function Video({ content }) {
  const videoUrl = content.file?.url || content.external?.url;

  return (
    <video src={videoUrl} controls className="w-full rounded-lg my-6" />
  );
}
