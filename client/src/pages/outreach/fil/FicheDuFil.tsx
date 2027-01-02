// La fiche ouverte depuis une liste du fil. Quelqu'un que Naya vient d'ajouter peut manquer à la liste
// des prospects déjà lue : on la relit une fois avant de renoncer.
import { useEffect, useRef } from "react";
import LeadDetail from "../LeadDetail";
import { useLeads } from "../useOutreach";

export default function FicheDuFil({ id, onFermer }: { id: number | null; onFermer: () => void }) {
  const { data: fiches, isFetching, refetch } = useLeads();
  const fiche = id == null ? null : fiches?.find((l) => l.id === id) ?? null;
  const relue = useRef<number | null>(null);
  useEffect(() => {
    if (id == null || fiche || !fiches || isFetching || relue.current === id) return;
    relue.current = id;
    void refetch();
  }, [id, fiche, fiches, isFetching, refetch]);
  return <LeadDetail lead={fiche} open={!!fiche} onOpenChange={(o) => { if (!o) onFermer(); }} />;
}
