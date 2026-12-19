"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlays";
import { callApi, fileRequest, type ResumeRow, resumeMessage, waitForSlot } from "./client-api";

export function ResumeControls({ resume, canDelete, deletedTo, onChange }: {
  resume: ResumeRow; canDelete: boolean; deletedTo?: string; onChange?: () => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(file?: File) {
    if (active.current) return;
    active.current = true;
    setBusy(true); setError("");
    try {
      const url = `/api/v1/resumes/${resume.id}/retry`;
      const result = await waitForSlot(() => callApi<ResumeRow>(url, file ? fileRequest(file, crypto.randomUUID()) : { method: "POST" }));
      const final = result.status === "QUEUED" && file
        ? await waitForSlot(() => callApi<ResumeRow>(`/api/v1/resumes/${resume.id}/process`, { method: "POST" }))
        : result;
      if (final.error) setError(resumeMessage(final.error));
      else toast.success("Resume processing completed");
      if (onChange) onChange(); else router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The retry could not be completed.");
    } finally { setBusy(false); active.current = false; }
  }

  async function remove() {
    setError(""); setBusy(true);
    try {
      await callApi<void>(`/api/v1/candidates/${resume.candidateId}`, { method: "DELETE" });
      toast.success("Candidate deleted");
      if (deletedTo) router.push(deletedTo);
      else if (onChange) onChange();
      else router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The candidate could not be deleted.");
    } finally { setBusy(false); }
  }
  return <div className="resume-controls">
    <div className="jd-actions">
      {resume.retry === "upload" && <><input type="file" accept=".pdf,.docx" hidden ref={input} onChange={(event) => {
        const file = event.target.files?.[0]; event.target.value = ""; if (file) void act(file);
      }} /><Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>Re-upload to retry</Button></>}
      {(resume.retry === "process" || resume.status === "QUEUED") && <Button type="button" variant="outline" disabled={busy} onClick={() => void act()}>
        {busy ? "Processing…" : resume.status === "QUEUED" ? "Process qualifications" : "Retry processing"}</Button>}
      {canDelete && <ConfirmDialog title="Delete candidate" detail="Permanently remove the candidate, contact information, resume text, and extracted qualifications."
        action={remove} disabled={busy} />}
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}
