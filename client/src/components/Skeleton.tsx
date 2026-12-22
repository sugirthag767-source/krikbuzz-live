export function Skeleton({ height = 20, width = "100%", className = "" }: { height?: number; width?: string | number; className?: string }) {
  return (
    <div
      className={`skeleton ${className}`}
      style={{ height, width }}
      aria-hidden="true"
    />
  );
}

export function MatchSkeleton() {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="glass" style={{ padding: 24, display: "grid", gap: 14 }}>
        <Skeleton height={18} width={140} />
        <Skeleton height={56} width={220} />
        <div style={{ display: "flex", gap: 10 }}>
          <Skeleton height={48} width={96} />
          <Skeleton height={48} width={96} />
          <Skeleton height={48} width={96} />
        </div>
      </div>
      <div className="glass" style={{ padding: 20, display: "grid", gap: 10 }}>
        <Skeleton height={22} width={180} />
        <Skeleton height={64} />
        <Skeleton height={64} />
        <Skeleton height={64} />
      </div>
    </div>
  );
}
