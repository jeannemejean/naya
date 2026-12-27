// PUR. Ce que la fenêtre d'un projet demande, refuse et envoie.
export type ValeursProjet = {
  name: string; projectKind: "personal" | "client"; clientName: string; clientContact: string; clientBrief: string;
  description: string; type: string; monetizationIntent: string; priorityLevel: string; dailyTimeBudgetHours: string; color: string;
};
/** `type` vide : déduit de « pour qui ». */
export const VIDE: ValeursProjet = {
  name: "", projectKind: "personal", clientName: "", clientContact: "", clientBrief: "", description: "", type: "",
  monetizationIntent: "exploratory", priorityLevel: "secondary", dailyTimeBudgetHours: "", color: "#3957A3",
};
export const COULEURS = ["#3957A3", "#A4BCC8", "#833945", "#1F2B4D", "#687390", "#9E7E87", "#7D8FA8"];
export const TYPES_PROJET: Record<string, string> = {
  Business: "▶", "Personal Brand": "◇", "Passion Project": "◯", "Client Project": "▷", Agency: "◆", Internal: "—", Lifestyle: "◇",
};
export const REVENUS = ["revenue-now", "authority-building", "exploratory", "none"] as const;
export const PRIORITES = ["primary", "secondary", "background"] as const;

export type ErreursProjet = Partial<Record<"name" | "clientName", "nomManque" | "nomClientManque">>;
export function erreursProjet(v: ValeursProjet): ErreursProjet {
  if (!v.name.trim()) return { name: "nomManque" };
  return v.projectKind === "client" && !v.clientName.trim() ? { clientName: "nomClientManque" } : {};
}

/** `ancien` : à la modification, un champ vidé doit s'effacer en base ; à la création, il n'est pas envoyé. */
export function corpsProjet(v: ValeursProjet, modification = false): Record<string, unknown> {
  const client = v.projectKind === "client", type = v.type || (client ? "Client Project" : "Business");
  const heures = v.dailyTimeBudgetHours.trim() === "" ? null : Math.min(16, Math.max(0, Math.round(Number(v.dailyTimeBudgetHours)) || 0));
  const texte = (s: string) => s.trim() || null;
  const facultatifs: Record<string, unknown> = {
    description: texte(v.description), dailyTimeBudgetHours: heures,
    ...(client || modification ? { clientName: client ? texte(v.clientName) : null, clientContact: client ? texte(v.clientContact) : null, clientBrief: client ? texte(v.clientBrief) : null } : {}),
  };
  return {
    name: v.name.trim(), projectKind: v.projectKind, type, icon: TYPES_PROJET[type] ?? "◇", color: v.color,
    monetizationIntent: v.monetizationIntent, priorityLevel: v.priorityLevel,
    ...Object.fromEntries(Object.entries(facultatifs).filter(([, x]) => modification || x !== null)),
  };
}

export function valeursDe(p: Record<string, any>): ValeursProjet {
  const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  return {
    name: s(p.name), projectKind: p.projectKind === "client" ? "client" : "personal", clientName: s(p.clientName), clientContact: s(p.clientContact), clientBrief: s(p.clientBrief),
    description: s(p.description), type: s(p.type), monetizationIntent: s(p.monetizationIntent) || VIDE.monetizationIntent, priorityLevel: s(p.priorityLevel) || VIDE.priorityLevel,
    dailyTimeBudgetHours: s(p.dailyTimeBudgetHours), color: s(p.color) || VIDE.color,
  };
}
