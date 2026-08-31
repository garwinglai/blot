"use client";

import { useRef, useState } from "react";
import { Input } from "@/components/ui";
import { OBJECTIVE_OPTIONS, TOOL_BY_KEY } from "@/lib/tools/intake";
import ToolIntake from "./ToolIntake";
import ChoiceGroup from "./ChoiceGroup";

const tool = TOOL_BY_KEY.ad;

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm";
const MAX_BYTES = 25 * 1024 * 1024;

export default function AdForm() {
  const [objective, setObjective] = useState("");
  const [goal, setGoal] = useState("");
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [preview, setPreview] = useState(null);
  const inputRef = useRef(null);

  function pick(chosen) {
    setFileError(null);
    if (!chosen) return;

    if (chosen.size > MAX_BYTES) {
      setFileError("That file is over 25MB. A smaller export will go through.");
      return;
    }
    // ⚠️ A VIDEO OVER ~18MB IS REFUSED HERE RATHER THAN AFTER THE EMAIL. Gemini
    // takes video inline up to about 18MB, so a 22MB clip would pass the upload,
    // pass verification, and fail at the one moment the visitor is watching —
    // having already spent their one free run on this tool.
    if (chosen.type.startsWith("video/") && chosen.size > 18 * 1024 * 1024) {
      setFileError("Videos need to be under about 18MB. A shorter cut or a lower bitrate export will work.");
      return;
    }

    setFile(chosen);
    // Revoked on replacement so a visitor swapping files a few times does not
    // leak an object URL each time.
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return chosen.type.startsWith("image/") ? URL.createObjectURL(chosen) : null;
    });
  }

  return (
    <ToolIntake
      tool={tool}
      values={{ objective, goal, file }}
      extraValid={!!objective && !!file && !fileError}
      buildBody={({ email, website, values }) => {
        // Multipart, because a file cannot ride in JSON. `payload` carries the
        // rest so the server sees one shape whichever transport was used.
        const form = new FormData();
        form.append("email", email);
        form.append("website", website);
        form.append("file", values.file);
        form.append("payload", JSON.stringify({ objective: values.objective, goal: values.goal }));
        return form;
      }}
    >
      <ChoiceGroup
        label="What is this ad meant to do?"
        options={OBJECTIVE_OPTIONS}
        value={objective}
        onChange={setObjective}
      />

      <div>
        <span className="block text-sm font-medium text-slate">The ad</span>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files?.[0]);
          }}
          className="mt-2 rounded-lg border border-dashed border-slate/70 p-6 text-center"
        >
          {preview ? (
            // A plain <img>, not next/image: this is a blob: URL pointing at the
            // visitor's own disk, and the optimizer cannot fetch what never left
            // their browser.
            <img src={preview} alt="Your ad" className="mx-auto max-h-56 rounded-md" />
          ) : file ? (
            <p className="text-sm text-ink">{file.name}</p>
          ) : (
            <p className="text-sm text-slate">Drop your ad here, or</p>
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-3 text-sm font-medium text-ink underline underline-offset-2 hover:text-slate"
          >
            {file ? "Choose a different one" : "choose a file"}
          </button>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
        {fileError && <p className="mt-2 text-sm text-apricot">{fileError}</p>}
      </div>

      <Input
        label="Anything specific you want checked? (optional)"
        placeholder="Does the hook work with the sound off"
        value={goal}
        maxLength={300}
        onChange={(e) => setGoal(e.target.value)}
      />
    </ToolIntake>
  );
}
