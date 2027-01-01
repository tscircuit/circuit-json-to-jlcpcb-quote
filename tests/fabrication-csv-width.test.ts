import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "lib/fabrication-files/get-bom-lines-from-csv"
import { getSidesWithComponents } from "lib/fabrication-files/get-sides-with-components"

const header = "Comment,Designator,JLCPCB Part #,Footprint"

test("an unquoted designator list cannot shift C2 into the part number", () => {
  const bom = [header, "10k,R1,C25804", "", "100nF,C1,C2,C14663,0402"]
  expect(() => getBomLinesFromCsv(bom.join("\r\n"))).toThrow(
    /CSV data row 2 has more fields than the header/,
  )
})

test("an unquoted comma cannot turn a bottom placement into a top one", () => {
  const placements = "Designator,Comment,Layer\nR1,10k,Thin film,Bottom"
  expect(() => getSidesWithComponents(placements)).toThrow(
    /CSV data row 1 has more fields than the header/,
  )
})

test("quoted commas, missing trailing cells and empty padding still work", () => {
  const lines = getBomLinesFromCsv(
    [header, '100nF,"C1,C2",C14663,0402, ,', "100nF,C3,C14663"].join("\n"),
  )
  expect(lines).toHaveLength(1)
  expect(lines[0]).toMatchObject({
    requestedJlcPartNumber: "C14663",
    designators: ["C1", "C2", "C3"],
    quantity: 3,
  })
})
