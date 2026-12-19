import { UploadCloud } from "lucide-react";
import { FuturePage } from "@/components/shared/future-page";

export const metadata = { title: "Resume Upload" };

export default function Page() {
  return <FuturePage title="Resume Upload" description="Resume intake for your hiring campaigns." icon={UploadCloud}
    message="Resume upload is planned" details={["Supported formats will be text-based PDF and DOCX.","Recruiters will upload resumes to a campaign with approved requirements."]} />;
}
