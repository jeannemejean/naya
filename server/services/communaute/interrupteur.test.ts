import { afterEach, describe, expect, it } from "vitest";
import { communauteActivePour } from "../fil/interrupteur";
import { instagramScopes, messagesPriveesActifs } from "../social-oauth";

describe("interrupteurs de la communauté", () => {
  it("communauteActivePour : liste ET fil", () => {
    expect(communauteActivePour("u1", { COMMUNAUTE_USERS: "u1", FIL_CONDUCTEUR_USERS: "u1" })).toBe(true);
    expect(communauteActivePour("u1", { COMMUNAUTE_USERS: "u1" })).toBe(false);
    expect(communauteActivePour("u1", { FIL_CONDUCTEUR_USERS: "u1" })).toBe(false);
  });

  afterEach(() => { delete process.env.INSTAGRAM_MESSAGES_SCOPE; });
  it("portées Instagram : messages seulement sous INSTAGRAM_MESSAGES_SCOPE=1", () => {
    expect(messagesPriveesActifs()).toBe(false);
    expect(instagramScopes()).not.toContain("instagram_business_manage_messages");
    process.env.INSTAGRAM_MESSAGES_SCOPE = "1";
    expect(messagesPriveesActifs()).toBe(true);
    expect(instagramScopes().split(",")).toContain("instagram_business_manage_messages");
  });
});
