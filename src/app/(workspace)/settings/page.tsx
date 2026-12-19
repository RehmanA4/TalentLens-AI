import { PageHeader } from "@/components/shared/presentation";
import { Card, Badge } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/layout/theme";
import { requireWorkspace } from "@/lib/auth/session";
import { readEnv } from "@/lib/env";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { workspace, role } = await requireWorkspace();
  const { APP_DATA_MODE, AI_PROVIDER } = readEnv();
  return <div className="page-stack"><PageHeader title="Settings" description="Review workspace access, data mode, and appearance." />
    <Card className="content-card settings-card"><h2>Workspace</h2>
      <dl><div><dt>Name</dt><dd>{workspace.name}</dd></div><div><dt>Your role</dt><dd><Badge>{role.toLowerCase()}</Badge></dd></div>
        <div><dt>Blind screening</dt><dd>{workspace.blindMode ? "Enabled" : "Disabled"}</dd></div>
        <div><dt>Data mode</dt><dd>{APP_DATA_MODE === "synthetic_demo" ? "Isolated synthetic demo" : "Private synthetic rehearsal"}</dd></div>
        <div><dt>Configured AI provider</dt><dd>{AI_PROVIDER === "fixture" ? "Demo fixtures" : AI_PROVIDER === "gemini" ? "Gemini" : "OpenAI-compatible"} · Processing planned</dd></div></dl>
    </Card>
    <Card className="content-card settings-card"><div className="section-heading"><div><h2>Appearance</h2>
      <p>Switch between light and dark themes on this browser.</p></div><ThemeToggle /></div></Card>
  </div>;
}
