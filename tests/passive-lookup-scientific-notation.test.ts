import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "lib/fabrication-files/get-bom-lines-from-csv"

test("scientific-notation values keep their exponent in the passive lookup", () => {
  const bomCsv = [
    "Designator,Value,Comment,Footprint",
    "C1,1e-7 F,,cap0603",
    "R1,,4.7E+3 Ohm,res0402",
  ].join("\n")

  const lines = getBomLinesFromCsv(bomCsv)
  const lookupByComment = new Map(
    lines.map((line) => [line.comment, line.passiveLookup]),
  )

  expect(lookupByComment.get("1e-7 F")?.query).toEqual({
    capacitance: (1e-7).toExponential(),
    package: "0603",
  })
  expect(lookupByComment.get("4.7E+3 Ohm")?.query).toEqual({
    resistance: "4700",
    package: "0402",
  })
})

test("plain SI-prefix values are unchanged", () => {
  const bomCsv = [
    "Designator,Value,Comment,Footprint",
    "R1,10k,,res0402",
    "C1,100n,,cap0603",
  ].join("\n")

  const lines = getBomLinesFromCsv(bomCsv)
  const lookupByComment = new Map(
    lines.map((line) => [line.comment, line.passiveLookup]),
  )
  expect(lookupByComment.get("10k")?.query).toEqual({
    resistance: "10000",
    package: "0402",
  })
  expect(lookupByComment.get("100n")?.query).toEqual({
    capacitance: (100 * 1e-9).toExponential(),
    package: "0603",
  })
})
