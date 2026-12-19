import { Skeleton } from "@/components/ui/primitives";

export default function LoadingWorkspace() {
  return <div role="status" aria-label="Loading workspace"><Skeleton className="loading-title" />
    <div className="metric-grid">{[0, 1, 2, 3].map((key) => <Skeleton className="loading-card" key={key} />)}</div>
  </div>;
}
