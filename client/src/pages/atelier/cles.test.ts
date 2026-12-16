import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cacheNeuf } from "@/test/rendu";
import { cleAtelier, estCleAtelier } from "./api";

describe("lancer un essai depuis « Tes envies » rafraîchit le tableau de l'atelier", () => {
  it("toutes les semaines en cache deviennent périmées ; l'atelier v2 (autre lecture) n'est pas touché", async () => {
    const cache = cacheNeuf();
    for (const cle of [cleAtelier("2026-12-14"), cleAtelier("2026-12-21"), ["/api/atelier-v2/actif"]]) cache.setQueryData(cle, {});
    await cache.invalidateQueries({ predicate: (q) => estCleAtelier(q.queryKey) });
    const perimee = (cle: string[]) => cache.getQueryState(cle)?.isInvalidated;
    expect([perimee(cleAtelier("2026-12-14")), perimee(cleAtelier("2026-12-21")), perimee(["/api/atelier-v2/actif"])]).toEqual([true, true, false]);
  });

  it("« /api/atelier » tout court ne vise aucune lecture : plus personne ne l'invalide", () => {
    const source = readFileSync("client/src/pages/atelier/v2/TesEnvies.tsx", "utf8");
    expect(source).not.toMatch(/queryKey: \["\/api\/atelier"\]/);
  });
});
