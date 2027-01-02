import { Component, createElement as h, type ReactNode, type CSSProperties } from "react";
import type { QueryClient } from "@tanstack/react-query";
import i18next from "i18next";
import { oublierMarqueStockee } from "@/lib/marque-active-stockee";
import { estErreurDeChargement, rechargerUneFois } from "@/lib/rechargement";

// Écran affiché quand une erreur non gérée remonte (crash de rendu, ou erreur de query
// propagée). Jamais de page blanche / crash brut. Écrit en createElement (pas de JSX)
// pour rester transformable par tous les outils (vitest/oxc inclus).
const wrap: CSSProperties = {
  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
  minHeight: "100vh", gap: 16, padding: 24, textAlign: "center",
  background: "var(--background, #F8F3EE)", fontFamily: "var(--police-texte, system-ui, sans-serif)",
};

// Cet écran doit s'afficher même si le dictionnaire n'est pas là : le français sert de secours.
const texte = (cle: string, secours: string) => (i18next.isInitialized ? i18next.t(cle) : secours);

// Le titre dit que c'est une ERREUR. « Naya cherche la meilleure réponse… » se lisait comme un
// chargement : on attendait devant un écran qui ne pouvait pas changer.
export function ErrorScreen({ onRetry }: { onRetry?: () => void }) {
  return h("div", { role: "alert", style: wrap },
    h("img", { src: "/naya-mark-elephant.png", alt: "", width: 56, height: 56, style: { objectFit: "contain", opacity: 0.9 } }),
    h("h2", { style: { fontSize: "1.25rem", fontWeight: 600, color: "var(--nuit, #1F2B4D)", margin: 0 } },
      texte("erreurPage.titre", "Cette page n'a pas pu se charger")),
    h("p", { style: { fontSize: "0.9rem", color: "rgb(var(--ton-encre-rgb, 43 45 28)/0.55)", maxWidth: 360, margin: 0 } },
      texte("erreurPage.texte", "Le serveur n'a pas répondu comme prévu. Ce que tu as enregistré est en sécurité. Réessaie ; si ça recommence, attends une minute ou reviens à l'accueil.")),
    h("button", {
      onClick: onRetry ?? (() => window.location.reload()),
      style: { marginTop: 8, padding: "8px 20px", borderRadius: 10, border: "none", background: "var(--nuit, #1F2B4D)", color: "var(--nuit-texte, #F8F3EE)", fontSize: "0.875rem", fontWeight: 600, cursor: "pointer" },
    }, texte("erreurPage.reessayer", "Réessayer")),
    // Un vrai chargement de page (pas une navigation interne) : il marche aussi quand c'est
    // l'accueil lui-même, ou toute l'application, qui est tombé.
    h("a", { href: "/", style: { fontSize: "0.875rem", color: "var(--nuit, #1F2B4D)", textDecoration: "underline" } },
      texte("erreurPage.accueil", "Revenir à l'accueil")),
  );
}

/**
 * Oublie les lectures en échec qui n'ont jamais rien rapporté : la page suivante (ou le retour sur
 * celle-ci) les redemande au lieu de retomber tout de suite sur la même erreur.
 */
export function oublierLecturesRatees(client: QueryClient): void {
  client.removeQueries({ type: "inactive", predicate: (q) => q.state.status === "error" && q.state.data === undefined });
}

interface Props {
  children: ReactNode;
  /** Adresse de la page : en changer sort de l'écran d'erreur (menu, retour du navigateur). */
  cle?: string;
  /** Appelé juste avant d'en sortir par un changement d'adresse. */
  surChangement?: () => void;
  /** À la place de l'écran d'erreur, pour un élément flottant (`null` : il disparaît, la page reste). */
  repli?: ReactNode;
}
interface State { hasError: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    console.error("[ErrorBoundary] Uncaught error:", error, info);
    // Page de l'ancienne version introuvable après une mise en ligne : on recharge, une fois.
    if (estErreurDeChargement(error)) rechargerUneFois(window.sessionStorage, Date.now(), () => window.location.reload());
  }

  componentDidUpdate(avant: Props) {
    if (!this.state.hasError || avant.cle === this.props.cle) return;
    this.props.surChangement?.();
    this.setState({ hasError: false });
  }

  handleRetry = () => {
    // « Réessayer » doit CHANGER quelque chose, sinon c'est un bouton qui ne peut pas
    // réussir — et on a déjà corrigé ce défaut ailleurs dans ce dépôt.
    //
    // Le 5 octobre 2026, après une réinitialisation de compte, le navigateur gardait
    // l'identifiant d'une marque supprimée. Au rechargement il était relu avant que le
    // serveur ait pu dire la vérité, les requêtes partaient sur une marque inexistante,
    // l'erreur remontait ici, et « Réessayer » rechargeait dans le MÊME état. Boucle
    // parfaite, dont on ne sortait qu'en vidant le stockage à la main.
    //
    // On oublie donc la marque active avant de recharger. Le coût est nul : le serveur
    // la renvoie au chargement suivant si elle existe encore. Et c'est volontairement
    // indépendant de l'erreur rencontrée — on ne sait pas laquelle a échoué, et le
    // geste doit marcher quelle que soit la cause.
    oublierMarqueStockee(window.localStorage);
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.repli !== undefined) return this.props.repli;
      return h(ErrorScreen, { onRetry: this.handleRetry });
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
