import { expect, it } from "vitest";
import { campagneDemandee } from "./campagne-demandee";

it("campagneDemandee : lit le projet et la campagne, ignore le reste", () => {
  expect(campagneDemandee("?projet=15&campagne=6")).toEqual({ projet: 15, campagne: 6 });
  expect(campagneDemandee("projet=15")).toEqual({ projet: 15, campagne: null });
  expect(campagneDemandee("campagne=6")).toBeNull();
  expect(campagneDemandee("projet=abc&campagne=-2")).toBeNull();
});
