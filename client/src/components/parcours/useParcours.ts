// Lecture du parcours (GET /api/parcours). Une panne ou l'interrupteur fermé retire le morceau, jamais la page.
import { useQuery } from "@tanstack/react-query";
import type { ParcoursLu, ReponseParcours } from "@shared/parcours";

export interface DemandeParcours { du: string; au: string; projet?: number | null; campagne?: number | null }

export function useParcours({ du, au, projet, campagne }: DemandeParcours, actif = true): { parcours: ReponseParcours | null; charge: boolean } {
  const params = new URLSearchParams({ du, au, ...(projet != null ? { projet: String(projet) } : {}), ...(campagne != null ? { campagne: String(campagne) } : {}) });
  const { data, isLoading } = useQuery<ParcoursLu>({
    queryKey: ["/api/parcours", params.toString()],
    queryFn: async () => {
      const res = await fetch(`/api/parcours?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    enabled: actif, retry: false, throwOnError: false, staleTime: 30_000,
  });
  return { parcours: data?.actif === true ? data : null, charge: actif && isLoading };
}
