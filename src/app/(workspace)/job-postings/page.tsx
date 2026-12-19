import { FilePenLine } from "lucide-react";
import { FuturePage } from "@/components/shared/future-page";

export const metadata = { title: "Job Posting Studio" };

export default function Page() {
  return <FuturePage title="Job Posting Studio" description="Use a campaign’s job description to prepare and review posting drafts." icon={FilePenLine}
    message="Posting generation is planned" details={["Drafts will be editable and tailored for the selected publishing channel."]} />;
}
