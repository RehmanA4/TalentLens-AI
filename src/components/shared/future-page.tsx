import Link from "next/link";
import { type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/primitives";
import { PageHeader, EmptyState } from "./presentation";

export function FuturePage({ title, description, icon, message, details }: { title: string; description: string; icon: LucideIcon; message: string; details?: string[] }) {
  return <div className="page-stack"><PageHeader title={title} description={description} />
    <Card><div className="section-heading dashboard-heading"><h2>Workspace</h2><Badge>Planned</Badge></div>
      <EmptyState icon={icon} title={message} description="This workflow becomes available in a later phase."
        action={<Button asChild variant="outline"><Link href="/campaigns">Open hiring campaigns</Link></Button>} />
      {details && <ul className="future-details">{details.map((value) => <li key={value}>{value}</li>)}</ul>}
    </Card>
  </div>;
}
