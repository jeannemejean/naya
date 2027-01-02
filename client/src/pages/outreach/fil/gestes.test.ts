// Ce qui se passe après un geste du fil : les tâches du planning se relisent (le serveur met à jour
// « Valider les messages »), et les avis de Relire ne recouvrent pas ses boutons.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { rendre } from "@/test/rendu";
import { queryClient } from "@/lib/queryClient";
import { annoncer, annoncerRefus } from "./annonce";
import { changerEtape, deprogrammer, useProgrammer, useRajouter, useTrier } from "./useFil";

const avis = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ toast: avis, useToast: () => ({ toast: avis, toasts: [] }) }));
vi.mock("@/lib/queryClient", async (original) => ({
  ...(await original<object>()),
  apiRequest: vi.fn(async () => ({ json: async () => ({ programmes: [], refus: [], retires: [], partis: [] }) })),
}));

const TACHES = [["/api/tasks"], ["/api/tasks/range"]];
const aRelire = () => TACHES.map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated);
/** Le geste d'un hook, pris dans un vrai rendu. */
function geste<T>(hook: () => T): T {
  let pris: T;
  const Prise = () => { pris = hook(); return null; };
  rendre(createElement(Prise), queryClient);
  return pris!;
}

describe("après un geste, les tâches du planning se relisent", () => {
  beforeEach(() => { queryClient.clear(); for (const cle of TACHES) queryClient.setQueryData(cle, []); });
  it.each<[string, () => Promise<unknown>]>([
    ["programmer", () => geste(() => useProgrammer(15)).mutateAsync({ leadIds: [1] })],
    ["annuler un envoi", () => deprogrammer(15, [1])],
    ["trier", () => geste(() => useTrier(15)).mutateAsync({ garder: [1], ecarter: [] })],
    ["rajouter", () => geste(useRajouter).mutateAsync({ id: 1 })],
    ["écarter", () => changerEtape(1, "no_follow")],
  ])("%s", async (_nom, faire) => {
    expect(aRelire()).toEqual([false, false]);
    await faire();
    expect(aRelire()).toEqual([true, true]);
  });
});

describe("les avis de Relire", () => {
  const t = ((cle: string) => cle) as any;
  beforeEach(() => avis.mockClear());
  it("s'affichent en haut, loin des boutons, « Annuler » compris", async () => {
    annoncer(t, "Programmé", async () => {}, { enHaut: true });
    annoncerRefus(t, new Error("500: oups"), { enHaut: true });
    avis.mock.calls[0][0].action.props.onClick();
    await vi.waitFor(() => expect(avis).toHaveBeenCalledTimes(3));
    for (const [a] of avis.mock.calls) expect(a.className).toContain("sm:top-4");
  });
  it("ailleurs, ils restent à leur place", () => {
    annoncer(t, "Programmé");
    expect(avis.mock.calls[0][0].className ?? "").not.toContain("top");
  });
});
