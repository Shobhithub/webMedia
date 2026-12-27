import { Label } from "@/components/ui/label";
import { Input, type InputProps } from "@/components/ui/input";

/** Labelled input with an accessible error message linked via aria-describedby. */
export function FormField({ id, label, error, hint, ...props }: InputProps & { id: string; label: string; error?: string | null; hint?: string }) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />
      {hint ? <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? <p id={`${id}-error`} className="text-xs text-destructive" role="alert">{error}</p> : null}
    </div>
  );
}
