import { UsersRound } from "lucide-react";
import { FuturePage } from "@/components/shared/future-page";

export const metadata = { title: "Candidates" };

export default function Page() {
  return <FuturePage title="Candidates" description="Review documented evidence against approved role requirements." icon={UsersRound}
    message="Candidate review is planned" />;
}
