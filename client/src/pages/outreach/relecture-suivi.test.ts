import { afterEach, describe, expect, it, vi } from "vitest";
import { MutationObserver, QueryObserver, notifyManager } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { gesteEnAttenteDeRelecture } from "./suivi-affichage";
import { estCleReponses } from "./useReponses";
import "./useOutreach"; // abonne le cache : toute mutation finie relit les lectures de suivi

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("un geste enregistré n'est plus proposé pendant que la fiche se relit", () => {
  it("règle : geste fait + fiche pas encore relue (ou relecture ratée) → on n'offre plus le bouton", () => {
    expect(gesteEnAttenteDeRelecture(true, { isFetching: true, isError: false })).toBe(true);
    expect(gesteEnAttenteDeRelecture(true, { isFetching: false, isError: true })).toBe(true);
    expect(gesteEnAttenteDeRelecture(true, { isFetching: false, isError: false })).toBe(false);
    expect(gesteEnAttenteDeRelecture(false, { isFetching: true, isError: false })).toBe(false);
  });

  it("de la validation à la fiche relue, le bouton « Valider » n'est jamais cliquable", async () => {
    // Vécu : « Valider » redevenait cliquable ~5 s après une validation réussie → deuxième envoi, 409.
    let lectures = 0;
    const cle = ["/api/leads/7/suivi"];
    const suivi = new QueryObserver(queryClient, {
      queryKey: cle, staleTime: 0, throwOnError: false,
      queryFn: async () => { lectures++; await attendre(20); return { etat: lectures > 1 ? "pret" : "a_valider" }; },
    });
    const valider = new MutationObserver(queryClient, { mutationFn: async () => { await attendre(5); return true; } });
    const cliquable: string[] = [];
    // batchCalls : exactement ce que font useQuery et useMutation pour redessiner.
    const releve = notifyManager.batchCalls(() => {
      const s = suivi.getCurrentResult(); const v = valider.getCurrentResult();
      const occupe = v.isPending || gesteEnAttenteDeRelecture(v.isSuccess, s);
      if (v.status !== "idle" && !occupe) cliquable.push((s.data as any).etat);
    });
    const fin1 = suivi.subscribe(releve); await attendre(40);
    const fin2 = valider.subscribe(releve);
    await valider.mutate(); await attendre(60);
    fin1(); fin2(); queryClient.clear();
    expect(lectures).toBe(2);
    expect(cliquable).not.toContain("a_valider");
    expect(cliquable).toContain("pret");
  });
});

describe("boîte Réponses", () => {
  afterEach(() => vi.restoreAllMocks());
  it("toutes ses lectures sont reconnues (la clé « /api/reponses » seule n'en touchait aucune)", () => {
    for (const cle of ["/api/reponses?statut=a_traiter", "/api/reponses/compte", "/api/reponses/12"]) expect(estCleReponses([cle])).toBe(true);
    expect(estCleReponses(["/api/leads"])).toBe(false);
  });
});
