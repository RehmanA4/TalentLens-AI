"use client";

import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { login } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";

export function LoginForm() {
  const [error, action, pending] = useActionState(login, "");
  return <form action={action} className="form-stack">
    <label>Email address <Input type="email" name="email" autoComplete="username" placeholder="you@company.com" maxLength={254} required /></label>
    <label>Password <Input type="password" name="password" autoComplete="current-password" required maxLength={128} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}<ArrowRight size={17} aria-hidden /></Button>
  </form>;
}
