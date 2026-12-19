import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { EmptyState } from "@/components/shared/presentation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";

export default function NotFound() {
  return <Card><EmptyState icon={BriefcaseBusiness} title="Campaign unavailable"
    description="This campaign may have been removed or may belong to another workspace."
    action={<Button asChild variant="outline"><Link href="/campaigns">Return to hiring campaigns</Link></Button>} />
  </Card>;
}
