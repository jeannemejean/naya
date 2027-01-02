// Ouvre la conversation avec Naya. Remplace le bouton flottant, qui recouvrait le bas des pages.
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

export default function DemanderANaya({ className, children }: { className: string; children?: ReactNode }) {
  const { t } = useTranslation();
  // Même lecture que le panneau : elle est partagée, pas refaite.
  const { data } = useQuery<{ unreadCount: number }>({ queryKey: ["/api/companion/pending"], throwOnError: false });
  const n = data?.unreadCount ?? 0;
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent("naya:open-companion", { detail: {} }))}>
      {children}
      <span>{t("strategies.menu.demander")}</span>
      {n > 0 && (
        <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--menu-compte)] px-1.5 text-[12px] font-semibold text-[color:var(--menu-compte-texte)]">
          <span aria-hidden="true">{n}</span><span className="sr-only">{t("strategies.menu.messages", { count: n })}</span>
        </span>
      )}
    </button>
  );
}
