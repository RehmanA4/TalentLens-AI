import { PageHeader } from "@/components/shared/presentation";
import { requireWorkspace } from "@/lib/auth/session";
import { sampleResumes } from "@/features/resumes/demo";
import { customSyntheticAllowed, resumeLimits } from "@/features/resumes/files";
import { campaignChoices, listResumes } from "@/features/resumes/read-model";
import { UploadWorkspace } from "@/features/resumes/upload-workspace";

export const metadata = { title: "Resume Upload" };

export default async function ResumePage({ searchParams }: { searchParams: Promise<{ campaignId?: string }> }) {
  const { workspace, role } = await requireWorkspace();
  const campaigns = await campaignChoices(workspace.id);
  const requested = (await searchParams).campaignId;
  const selected = campaigns.find((item) => item.id === requested) ?? campaigns.find((item) => item.ready) ?? campaigns[0] ?? null;
  const initial = selected ? await listResumes(workspace.id, selected.id, workspace.blindMode) : [];
  return <div className="page-stack profile-workspace">
    <PageHeader title="Resume Upload" description="Add PDF and DOCX resumes to a campaign and review their extracted qualifications." />
    <UploadWorkspace key={selected?.id ?? "empty"} campaigns={campaigns} selected={selected} limits={resumeLimits()}
      initial={initial} allowCustomSynthetic={customSyntheticAllowed()} samples={sampleResumes.map(({ id, filename }) => ({ id, filename }))} canDelete={role === "OWNER"} />
  </div>;
}
