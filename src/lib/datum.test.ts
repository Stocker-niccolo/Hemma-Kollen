import { describe, expect, it } from "vitest";
import { dagarTill, forfallsText, isoDatum } from "./datum";

describe("förfallodatum i kalenderdagar", () => {
  it.each([0, 8, 15, 23])("är 'I dag' hela dagen (kl %i)", (timme) => {
    const nu = new Date(2026, 11, 22, timme, 30);
    expect(forfallsText("2026-12-22", nu)).toBe("I dag");
    expect(forfallsText("2026-12-23", nu)).toBe("I morgon");
    expect(forfallsText("2026-12-21", nu)).toBe("1 dag sen");
  });

  it("räknar rätt över sommartidsskiftet", () => {
    expect(dagarTill("2027-03-29", new Date(2027, 2, 27, 23, 0))).toBe(2);
  });

  it("isoDatum använder lokal dag även strax efter midnatt", () => {
    expect(isoDatum(new Date(2026, 11, 22, 0, 15))).toBe("2026-12-22");
  });
});
