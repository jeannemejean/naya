import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { MutationObserver, QueryObserver, notifyManager } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { cacheNeuf, premiereLectureRatee, rafraichissementRate, rendre } from "@/test/rendu";
import { gesteEnAttenteDeRelecture } from "./suivi-affichage";
import { estCleReponses } from "./useReponses";
import "./useOutreach"; // abonne le cache : toute mutation finie relit les lectures de suivi
import SuiviProspect from "./SuiviProspect";
import ProspectsTab from "./ProspectsTab";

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

  it("relecture ratée : la fiche reste affichée, avec de quoi réessayer", () => {
    const cache = cacheNeuf();
    rafraichissementRate(cache, ["/api/leads/7/suivi"], { etat: { code: "en_cours", phrase: "Deuxième message parti hier." }, fil: [], action: null });
    const html = rendre(createElement(SuiviProspect, { lead: { id: 7, name: "Prospect test" } as any }), cache);
    expect(html).toContain("Deuxième message parti hier.");
    expect(html).toContain("Réessayer");
  });
});

describe("liste des prospects : chargement, panne et vide sont trois choses différentes", () => {
  const tab = (cache = cacheNeuf(), filtre: any = "tous") =>
    rendre(createElement(ProspectsTab, { campaignId: 3, filtre, onFiltre: () => {} }), cache);
  const campagne = (cache: ReturnType<typeof cacheNeuf>) => {
    cache.setQueryData(["/api/prospection/campaigns"], [{ id: 3, name: "Cavistes", status: "active" }]);
    cache.setQueryData(["/api/leads"], [{ id: 9, name: "Prospect test", prospectionCampaignId: 3, score: "cold" }]);
    cache.setQueryData(["/api/prospection/campaigns/3/sequence"], [{ id: 1, stepOrder: 1 }]);
  };

  it("pendant le chargement : ni « Aucun prospect », ni « Définis d'abord une séquence »", () => {
    const html = tab();
    expect(html).not.toContain("Aucun prospect pour l");
    expect(html).not.toContain("abord une séquence");
    expect(html).toContain("Chargement des prospects");
  });

  it("filtre « à valider » : tant que les états ne sont pas là, on ne dit pas « aucun »", () => {
    const cache = cacheNeuf(); campagne(cache);
    expect(tab(cache, "a_valider")).not.toContain("Aucun prospect dans ce filtre");
    premiereLectureRatee(cache, ["/api/prospection/a-faire?campagneId=3"]);
    const html = tab(cache, "a_valider");
    expect(html).not.toContain("Aucun prospect dans ce filtre");
  });

  it("vraiment vide : on le dit", () => {
    const cache = cacheNeuf(); campagne(cache);
    cache.setQueryData(["/api/prospection/a-faire?campagneId=3"], { lignes: [], etats: { 9: "prets" }, comptes: {}, salves: [], sansCampagne: 0 });
    expect(tab(cache, "a_valider")).toContain("Aucun prospect dans ce filtre");
  });
});

describe("boîte Réponses", () => {
  afterEach(() => vi.restoreAllMocks());
  it("toutes ses lectures sont reconnues (la clé « /api/reponses » seule n'en touchait aucune)", () => {
    for (const cle of ["/api/reponses?statut=a_traiter", "/api/reponses/compte", "/api/reponses/12"]) expect(estCleReponses([cle])).toBe(true);
    expect(estCleReponses(["/api/leads"])).toBe(false);
  });
});
