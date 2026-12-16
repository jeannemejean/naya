import { describe, expect, it } from "vitest";
import { raisonSansTachesDeFond as raison } from "./taches-de-fond-permises";

describe("raisonSansTachesDeFond", () => {
  it("la production travaille, même avec l'interrupteur local", () => {
    expect(raison({ NODE_ENV: "production", RAILWAY_ENVIRONMENT_NAME: "production" })).toBeNull();
    expect(raison({ NODE_ENV: "production", RAILWAY_ENVIRONMENT_NAME: "production", NAYA_SANS_TACHES_DE_FOND: "1" })).toBeNull();
    expect(raison({ NODE_ENV: "production", RAILWAY_ENVIRONMENT: "Production" })).toBeNull();
  });
  it("la copie « dev » de l'hébergeur ne travaille jamais, bien que construite en mode production", () => {
    expect(raison({ NODE_ENV: "production", RAILWAY_ENVIRONMENT_NAME: "dev" })).toContain("dev");
    expect(raison({ NODE_ENV: "production", RAILWAY_ENVIRONMENT: "naya-pr-12" })).toContain("naya-pr-12");
  });
  it("hors hébergeur : rien ne change", () => {
    expect(raison({ NODE_ENV: "production" })).toBeNull();
    expect(raison({ NODE_ENV: "development" })).toBeNull();
    expect(raison({ NODE_ENV: "development", NAYA_SANS_TACHES_DE_FOND: "1" })).toContain("locale");
  });
});
