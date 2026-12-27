import { AlertTriangle } from "lucide-react";

/** Shown instead of crashing when a required external service is not configured. */
export function SetupRequired({ title, items }: { title: string; items: string[] }) {
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-lg border border-amber-500/40 bg-amber-500/10 p-6 text-sm">
      <div className="mb-2 flex items-center gap-2 font-semibold">
        <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
        {title}
      </div>
      <p className="mb-3 text-muted-foreground">Add these values to your environment (for example <code>.env.local</code>), then restart the server:</p>
      <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      <p className="mt-3 text-muted-foreground">See the README for step-by-step setup.</p>
    </div>
  );
}
