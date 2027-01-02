// Une partie repliée : son titre dit ce qu'elle contient avant de l'ouvrir.
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function Repli({ titre, children, ouvert }: { titre: string; children: ReactNode; ouvert?: boolean }) {
  return (
    <details open={ouvert} className="group border-t border-[rgb(var(--naya-olive-rgb)/0.14)] first:border-t-0">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 rounded-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {titre}
        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" strokeWidth={1.75} aria-hidden="true" />
      </summary>
      <div className="space-y-3 pb-5">{children}</div>
    </details>
  );
}
