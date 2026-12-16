import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MutationObserver, type MutationObserverOptions } from "@tanstack/react-query";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { queryClient } from "./queryClient";
import { toast, useToast } from "@/hooks/use-toast";

const Message = () => createElement("i", null, String(useToast().toasts[0]?.title ?? ""));
const affiche = () => renderToStaticMarkup(createElement(Message)).replace(/<\/?i>/g, "");
const rater = async (options: Partial<MutationObserverOptions> = {}) => {
  toast({ title: "avant" });
  await new MutationObserver(queryClient, { mutationFn: async () => { throw new Error("500: oups"); }, ...options }).mutate().catch(() => {});
  return affiche();
};

describe("un geste qui échoue se voit toujours", () => {
  it("sans message prévu : un mot générique, jamais le texte brut du serveur", async () => {
    const vu = await rater();
    expect(vu).not.toBe("avant");
    expect(vu).toContain("pas marché");
    expect(vu).not.toContain("500");
  });
  it("le geste a son propre message : c'est lui qu'on voit", async () => {
    expect(await rater({ onError: () => { toast({ title: "Ce post est déjà publié" }); } })).toBe("Ce post est déjà publié");
  });
  it("l'écran montre déjà l'erreur à sa place (meta.erreurGeree) : pas de doublon", async () => {
    expect(await rater({ meta: { erreurGeree: true } })).toBe("avant");
  });
});

describe("une réponse en erreur n'est jamais prise pour une réussite", () => {
  const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? (f.name === "accueil-retire" ? [] : fichiers(join(d, f.name))) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(d, f.name)] : []);
  it("aucun « fetch(…).then(res => res.json()) » : il annonce « Supprimé » sur un refus du serveur", () => {
    const brut = fichiers("client/src").filter((f) => {
      // Un fetch direct dont la réponse est lue sans regarder son statut, dans la même expression.
      const source = readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
      return /[^.\w]fetch\((?:(?!\bfetch\(|;)[\s\S])*?\)\s*\.then\(\(?\w+\)? => \w+\.json\(\)\)/.test(source);
    });
    expect(brut).toEqual([]);
  });
});
