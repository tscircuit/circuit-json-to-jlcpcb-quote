import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "../lib/fabrication-files/get-bom-lines-from-csv"
import { getPassiveLookup } from "../lib/fabrication-files/get-passive-lookup"

test("BOM lookup uses the complete scientific rating from Value or Comment", () => {
  const lines = getBomLinesFromCsv(
    [
      "Designator,Value,Comment,Footprint",
      "C1,1e-7 F,,cap0603",
      "R1,,4.7E+3 Ohm,res0402",
    ].join("\n"),
  )
  expect(lines.map((line) => line.passiveLookup)).toEqual([
    { category: "capacitors", query: { capacitance: "1e-7", package: "0603" } },
    { category: "resistors", query: { resistance: "4700", package: "0402" } },
  ])
})

test("malformed or out-of-range exponents do not produce a part query", () => {
  for (const Value of ["10e", "2.2e-", "1e999", "1e308k", "1e-999"]) {
    expect(getPassiveLookup({ Value, Footprint: "res0603" })).toBeUndefined()
  }
})

test("ordinary SI values retain their existing scale", () => {
  expect(
    getPassiveLookup({ Value: "0e+3", Footprint: "res0402" })?.query,
  ).toEqual({ resistance: "0", package: "0402" })
  expect(getPassiveLookup({ Value: "4.7k", Footprint: "res0402" })).toEqual({
    category: "resistors",
    query: { resistance: "4700", package: "0402" },
  })
})
