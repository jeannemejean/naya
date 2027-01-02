import { Suspense } from "react";
import { createRoot } from "react-dom/client";
import "@/lib/i18n";
import App from "./App";
import "./index.css";
import "./aquarelle.css";
import { installerRechargementApresMiseEnLigne } from "@/lib/rechargement";

installerRechargementApresMiseEnLigne();

createRoot(document.getElementById("root")!).render(
 <Suspense fallback={<div />}>
 <App />
 </Suspense>
);
