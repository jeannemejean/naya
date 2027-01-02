import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { User } from "@shared/schema";
import { oublierAquarelle } from "@/lib/aquarelle-memoire";
import type { Language } from "@shared/language";

type AuthUser = User & {
  access?: { allowed: boolean; status: string | null; trialEndsAt: string | null; cancelAtPeriodEnd: boolean };
  ai?: { blocked: boolean };
  language?: Language;
};

export function useAuth() {
  const queryClient = useQueryClient();

  const { data: user, isLoading } = useQuery<AuthUser>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  async function logout() {
    try {
      await apiRequest("POST", "/api/auth/logout");
    } catch (_) {
      // ignorer les erreurs réseau — on déconnecte quand même côté client
    }
    oublierAquarelle();
    queryClient.clear();
    window.location.href = "/entrer"; // la page publique n'a pas de lien de connexion
  }

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    hasAccess: !!user?.access?.allowed,
    aiBlocked: !!user?.ai?.blocked,
    language: user?.language,
    logout,
  };
}
