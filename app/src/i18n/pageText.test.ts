import { describe, expect, it } from "vitest";
import { cityAndName } from "./pageText";

describe("cityAndName", () => {
  it.each([
    ["Bogotá", "El Dorado International Airport", "Bogotá El Dorado"],
    ["Chicago", "O'Hare International Airport", "Chicago O'Hare"],
    ["Caracas", "Simón Bolívar International Airport (Venezuela)", "Caracas Simón Bolívar"],
    ["Washington, D.C.", "Dulles International Airport", "Washington, D.C. Dulles"],
    ["Toronto", "Toronto Pearson International Airport", "Toronto Pearson"],
    ["Montreal", "Montréal–Trudeau International Airport", "Montréal–Trudeau"],
  ])("joins %s and %s", (City, Name, expected) => {
    expect(cityAndName({ City, Name })).toBe(expected);
  });

  it.each([
    ["Tucson", "Tucson International Airport"],
    ["Atlanta", "Hartsfield–Jackson Atlanta International Airport"],
    ["Portland", "Portland International Jetport"],
    ["Washington, D.C.", "Ronald Reagan Washington National Airport"],
    ["Sandy Lake First Nation", "Sandy Lake Airport"],
    ["Puerto Vallarta", "Licenciado Gustavo Díaz Ordaz International Airport"],
  ])("keeps %s alone for %s", (City, Name) => {
    expect(cityAndName({ City, Name })).toBe(City);
  });
});
