import type { ReactNode } from "react";
import { type LucideIcon } from "lucide-react";

export function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="page-title"><div><h1>{title}</h1><p>{description}</p></div>{action}</header>;
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={21} aria-hidden /></div>
    <h3>{title}</h3><p>{description}</p>{action}
  </div>;
}

export function ErrorState({ title, retry }: { title: string; retry: () => void }) {
  return <div className="surface error-state" role="alert"><h2>{title}</h2>
    <p>Try loading the page again.</p><button className="button button-primary" onClick={retry}>Try again</button>
  </div>;
}
