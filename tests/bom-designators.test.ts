import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "../lib/fabrication-files/get-bom-lines-from-csv"

test("a repeated designator within one BOM row cannot inflate quantity", () => {
  expect(() =>
    getBomLinesFromCsv(`Designator,Comment,LCSC
"R1, R2, R1",10k,C25804`),
  ).toThrow("Duplicate BOM designator: R1")
})

test("a designator cannot appear twice across BOM rows, even for different parts", () => {
  for (const part of ["C25804", "C25805"]) {
    expect(() =>
      getBomLinesFromCsv(`Designator,Comment,LCSC
R1 R2,10k,C25804
R2,10k,${part}`),
    ).toThrow("Duplicate BOM designator: R2")
  }
})

test("different placements of the same part still group across rows", () => {
  const lines = getBomLinesFromCsv(`Designator,Comment,LCSC
"R1, R2",10k,C25804
R10,10k,C25804`)
  expect(lines).toHaveLength(1)
  expect(lines[0]).toMatchObject({
    designators: ["R1", "R2", "R10"],
    quantity: 3,
    requestedJlcPartNumber: "C25804",
  })
})
