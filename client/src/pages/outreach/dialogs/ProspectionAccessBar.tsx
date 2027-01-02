// Ce que l'option Enrichissement ouvre, pour qui ne l'a pas. Le compteur de profils lus par semaine est
// dit là où il compte : dans « Naya prépare ».
import { prospectionWidgetModel, type ProspectionStatusDTO } from '@/lib/prospection-widget';

export default function ProspectionAccessBar({ status }: { status?: ProspectionStatusDTO }) {
  const m = prospectionWidgetModel(status);
  if (m.mode !== 'upsell') return null;
  return (
      <div className="mb-5 rounded-carte border border-border bg-naya-olive-06 px-5 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 flex-shrink-0">
        <p className="text-sm text-muted-foreground">
          Passe à l'option <span className="font-medium text-foreground">Enrichissement (+15€/mois)</span> pour accéder à l'audit IA et aux messages personnalisés.
        </p>
        <a
          href="/settings"
          className="text-sm font-medium text-naya-olive whitespace-nowrap hover:underline"
        >
          Activer l'enrichissement →
        </a>
      </div>
  );
}
