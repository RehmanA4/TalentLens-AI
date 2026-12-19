"use client";

import { useActionState, startTransition } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/primitives";
import { saveCampaign } from "./actions";
import { sampleJd } from "./jd-sample";

type Fields = { title: string; company: string; department: string; location: string; employmentType: string; jobDescription: string };

export function CampaignForm() {
  const [error, action, pending] = useActionState(saveCampaign, "");
  const { register, handleSubmit, setValue } = useForm<Fields>();
  return <form action={action} className="form-stack" onSubmit={handleSubmit((fields) => {
    const data = new FormData();
    Object.entries(fields).forEach(([key, value]) => data.set(key, value));
    startTransition(() => action(data));
  })}>
    <div className="form-columns">
      <label>Job title<Input required minLength={2} maxLength={160} {...register("title")} /></label>
      <label>Company<Input required minLength={2} maxLength={120} {...register("company")} /></label>
      <label>Department<Input required minLength={2} maxLength={120} {...register("department")} /></label>
      <label>Location<Input required minLength={2} maxLength={160} {...register("location")} /></label>
    </div>
    <label>Employment type<Select required {...register("employmentType")}>
      <option value="FULL_TIME">Full-time</option><option value="PART_TIME">Part-time</option>
      <option value="CONTRACT">Contract</option><option value="INTERNSHIP">Internship</option>
    </Select></label>
    <label>Job description<Textarea rows={7} minLength={20} maxLength={20000} required {...register("jobDescription")} /></label>
    <div><Button type="button" variant="outline" onClick={() => setValue("jobDescription", sampleJd)}>Use synthetic sample description</Button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div><Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create hiring campaign"}</Button></div>
  </form>;
}
