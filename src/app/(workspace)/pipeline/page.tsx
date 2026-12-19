import { Columns3 } from "lucide-react";
import { FuturePage } from "@/components/shared/future-page";

export const metadata = { title: "Recruitment Pipeline" };

export default function Page() {
  return <FuturePage title="Recruitment Pipeline" description="Track candidates across recruiter-controlled recruitment stages." icon={Columns3}
    message="Pipeline management is planned" details={["Uploaded · Under Review · Shortlisted · Interview · Hired · Not Proceeding"]} />;
}
