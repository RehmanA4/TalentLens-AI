import { PageHeader } from "@/components/shared/presentation";
import { Card } from "@/components/ui/primitives";
import { CampaignForm } from "@/features/campaigns/forms";

export const metadata = { title: "Create campaign" };

export default function NewCampaignPage() {
  return <div className="page-stack"><PageHeader title="Create hiring campaign" description="Capture the role and its description before selecting review criteria." />
    <Card className="content-card form-card"><CampaignForm /></Card>
  </div>;
}
