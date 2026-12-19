import { redirect } from "next/navigation";
import { Brand } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { currentSession } from "@/lib/auth/session";
import { openDemo } from "@/lib/auth/actions";
import { readEnv } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  if (await currentSession()) redirect("/dashboard");
  const { reason } = await searchParams;
  const demo = readEnv().APP_DATA_MODE === "synthetic_demo";
  return <main className="login-layout">
    <div className="login-brand"><Brand /><div><h1>Evidence-driven recruitment intelligence.</h1>
      <p>Organize hiring campaigns, review documented qualifications, and keep hiring decisions with your team.</p></div>
    </div>
    <div className="login-panel"><div className="login-card"><h2>Sign in to your workspace</h2>
      <p className="muted">Use the recruiter account provisioned for your workspace.</p>
      <LoginForm />
      {demo && <form action={openDemo} className="demo-login"><Button variant="outline" type="submit">Open a synthetic demo workspace</Button>
        {reason === "demo-limit" && <p role="alert" className="form-error">The demo limit has been reached. Try again later.</p>}
      </form>}
    </div></div>
  </main>;
}
