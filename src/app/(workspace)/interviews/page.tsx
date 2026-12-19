import { MessagesSquare } from "lucide-react";
import { FuturePage } from "@/components/shared/future-page";

export const metadata = { title: "Interview Preparation" };

export default function Page() {
  return <FuturePage title="Interview Preparation" description="Prepare role-specific questions from approved requirements." icon={MessagesSquare}
    message="Interview guides are planned" />;
}
