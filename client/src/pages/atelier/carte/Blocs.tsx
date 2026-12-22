// Les briques de la carte de création : une étape numérotée, et une option repliée en une ligne
// (son nom, sa valeur, un chevron). Fermée, elle dit déjà ce qui est choisi.
import { useId, useState, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Etape({ n, titre, droite, children, testId }: { n?: number; titre: string; droite?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className="space-y-3" data-testid={testId}>
      <div className="flex min-h-6 items-center gap-2.5">
        {n != null && (
          <span aria-hidden className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
        )}
        <h3 className="text-[15px] font-semibold text-foreground">{titre}</h3>
        <span className="ml-auto text-[12px] text-muted-foreground" aria-live="polite">{droite}</span>
      </div>
      {children}
    </section>
  );
}

export function LigneOption({ icone: Icone, titre, valeur, ouverteDabord = false, children, testId }: {
  icone: LucideIcon; titre: string; valeur?: string | null; ouverteDabord?: boolean; children: ReactNode; testId?: string;
}) {
  const [ouverte, setOuverte] = useState(ouverteDabord);
  const id = useId();
  return (
    <div data-testid={testId}>
      <button type="button" aria-expanded={ouverte} aria-controls={id} onClick={() => setOuverte((o) => !o)}
        className="flex min-h-12 w-full items-center gap-3 px-4 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <Icone className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
        <span className="flex-shrink-0 text-sm text-foreground">{titre}</span>
        <span className="ml-auto min-w-0 truncate text-[13px] text-muted-foreground">{valeur}</span>
        <ChevronDown className={cn("h-4 w-4 flex-shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", ouverte && "rotate-180")} />
      </button>
      {ouverte && <div id={id} className="mx-3 mb-3 space-y-3 rounded-2xl bg-muted p-4">{children}</div>}
    </div>
  );
}
