import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { logout } from "@/lib/auth/actions";
import { requireWorkspace } from "@/lib/auth/session";

export default async function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireWorkspace();
  return <WorkspaceShell workspace={session.workspace.name} name={session.user.name} logout={logout}>{children}</WorkspaceShell>;
}
