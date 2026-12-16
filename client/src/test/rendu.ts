// Aide de test : rendre un vrai composant (HTML statique) avec un cache React Query préparé, les
// réglages de l'application (queryClient.ts) et le dictionnaire français. Aucun appel réseau : en
// rendu statique, React Query lit le cache mais ne lance rien.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { Router } from "wouter";
import fr from "@/locales/fr";
import { queryClient } from "@/lib/queryClient";
import { TooltipProvider } from "@/components/ui/tooltip";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });

/** Un cache neuf, avec les mêmes réglages que l'application. */
export function cacheNeuf(): QueryClient {
  return new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
}

/** La lecture a déjà réussi, puis son dernier rafraîchissement a échoué (mise en ligne, réseau). */
export function rafraichissementRate(cache: QueryClient, cle: QueryKey, data: unknown): void {
  cache.setQueryData(cle, data);
  cache.getQueryCache().find({ queryKey: cle, exact: true })!
    .setState({ status: "error", error: new Error("502: Bad Gateway"), fetchStatus: "idle" });
}

/** La toute première lecture a échoué : il n'y a rien à montrer. */
export function premiereLectureRatee(cache: QueryClient, cle: QueryKey): void {
  cache.getQueryCache().build(cache, { queryKey: cle })
    .setState({ status: "error", error: new Error("500: oups"), fetchStatus: "idle" });
}

export function rendre(element: ReactElement, cache: QueryClient = cacheNeuf(), chemin = "/"): string {
  const [ssrPath, ssrSearch = ""] = chemin.split("?");
  return renderToStaticMarkup(
    createElement(I18nextProvider, { i18n },
      createElement(QueryClientProvider, { client: cache },
        createElement(TooltipProvider, null,
          createElement(Router as any, { ssrPath, ssrSearch }, element)))));
}
