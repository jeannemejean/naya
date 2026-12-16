import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient } from "@tanstack/react-query";
import fr from "@/locales/fr";
import { ErrorBoundary, ErrorScreen, oublierLecturesRatees } from "./ErrorBoundary";

describe("ErrorBoundary", () => {
  it("l'écran d'erreur dit que c'est une erreur, et comment en sortir", () => {
    // « Naya cherche la meilleure réponse… » se lisait comme un chargement : on attendait pour rien.
    const html = renderToStaticMarkup(createElement(ErrorScreen));
    expect(html).not.toContain("Naya cherche la meilleure réponse");
    expect(html).toContain("pas pu se charger");
    expect(html).toContain("Réessayer");
    expect(html).toContain('href="/"');
  });

  it("le texte de secours (dictionnaire absent) est celui du dictionnaire français", () => {
    const html = renderToStaticMarkup(createElement(ErrorScreen)).replace(/&#x27;/g, "'");
    for (const texte of Object.values(fr.erreurPage)) expect(html).toContain(texte);
  });

  it("getDerivedStateFromError bascule en hasError (→ l'écran sera rendu)", () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });
  });

  it("rend normalement les enfants quand il n'y a pas d'erreur", () => {
    const html = renderToStaticMarkup(
      createElement(ErrorBoundary, null, createElement("div", null, "CONTENU OK")),
    );
    expect(html).toContain("CONTENU OK");
    expect(html).not.toContain("pas pu se charger");
  });
});

describe("changer de page sort de l'écran d'erreur", () => {
  const enErreur = (props: any) => {
    const b = new ErrorBoundary(props);
    b.state = { hasError: true };
    const setState = vi.spyOn(b, "setState").mockImplementation(() => {});
    return { b, setState };
  };

  it("nouvelle adresse → l'erreur est levée et les lectures ratées oubliées", () => {
    const surChangement = vi.fn();
    const { b, setState } = enErreur({ children: null, cle: "/semaine", surChangement });
    b.componentDidUpdate({ children: null, cle: "/projects" });
    expect(surChangement).toHaveBeenCalledOnce();
    expect(setState).toHaveBeenCalledWith({ hasError: false });
  });

  it("même adresse → l'écran d'erreur reste", () => {
    const { b, setState } = enErreur({ children: null, cle: "/semaine" });
    b.componentDidUpdate({ children: null, cle: "/semaine" });
    expect(setState).not.toHaveBeenCalled();
  });

  it("`repli` : un élément flottant en panne disparaît, sans écran d'erreur", () => {
    const { b } = enErreur({ children: createElement("p", null, "bulle"), repli: null });
    expect(b.render()).toBeNull();
  });

  it("une lecture ratée sans donnée repart de zéro ; les autres ne bougent pas", async () => {
    // Sans ça, React Query ne relance pas une lecture en échec au remontage (retryOnMount est
    // coupé par throwOnError) : revenir sur la page réaffichait l'erreur sans rien demander.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await client.prefetchQuery({ queryKey: ["ratee"], queryFn: async () => { throw new Error("500"); } });
    client.setQueryData(["bonne"], 1);
    expect(client.getQueryState(["ratee"])!.status).toBe("error");
    oublierLecturesRatees(client);
    expect(client.getQueryState(["ratee"])?.status ?? "pending").toBe("pending");
    expect(client.getQueryData(["bonne"])).toBe(1);
  });
});
