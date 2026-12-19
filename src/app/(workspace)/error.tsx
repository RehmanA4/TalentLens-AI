"use client";

import { ErrorState } from "@/components/shared/presentation";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <ErrorState title="This workspace page could not load" retry={reset} />;
}
