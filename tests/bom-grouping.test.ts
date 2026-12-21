import { expect, test } from "bun:test"
import { getBomLinesFromCsv } from "lib/fabrication-files/get-bom-lines-from-csv"
import { lookupJlcParts } from "lib/index"
import { createFakeFetch } from "./fixtures/create-fake-fetch"

const header = "Designator,Comment,Value,Footprint,JLCPCB Part #"

test("same comment and package can require two different resistor lookups", async () => {
  const bom = getBomLinesFromCsv(
    [
      header,
      "R1,Resistor,10k,res0402,",
      "R2,Resistor,1k,res0402,",
      "R3,Resistor,10k,res0402,",
    ].join("\n"),
  )
  const tenK = { mfr: "10k", package: "0402", price: 0.03 }
  const oneK = { mfr: "1k", package: "0402", price: 0.01 }
  const result = await lookupJlcParts(bom, {
    jlcsearchBaseUrl: "https://jlcsearch.test",
    fetch: createFakeFetch({
      components: { C1: tenK, C2: oneK },
      jlcsearchLists: {
        "/resistors/list.json?resistance=10000&package=0402": [
          { lcsc: 1, ...tenK },
        ],
        "/resistors/list.json?resistance=1000&package=0402": [
          { lcsc: 2, ...oneK },
        ],
      },
    }),
  })
  expect(result.unresolvedBomLines).toEqual([])
  expect(
    result.pricedBom.map(({ designators, quantity, part }) => [
      designators,
      quantity,
      part.lcsc,
      part.unitPrice,
    ]),
  ).toEqual([
    [["R1", "R3"], 2, "C1", 0.03],
    [["R2"], 1, "C2", 0.01],
  ])
})

test("an unrated row cannot inherit a rated row's lookup in either order", () => {
  const rated = "C1,Capacitor,100n,cap0603,"
  const other = "C2,Capacitor,,cap0603,"
  for (const rows of [
    [rated, other],
    [other, rated],
  ]) {
    const lines = getBomLinesFromCsv([header, ...rows].join("\n"))
    expect(lines).toHaveLength(2)
    expect(
      lines.find((v) => v.designators.includes("C1"))?.passiveLookup?.category,
    ).toBe("capacitors")
    expect(
      lines.find((v) => v.designators.includes("C2"))?.passiveLookup,
    ).toBeUndefined()
  }
})

test("an explicit part number still groups rows regardless of display text", () => {
  const lines = getBomLinesFromCsv(
    [header, "R1,Resistor,10k,res0402,C1", "R2,Pullup,10000,res0402,C1"].join(
      "\n",
    ),
  )
  expect(lines).toHaveLength(1)
  expect(lines[0]?.designators).toEqual(["R1", "R2"])
  expect(lines[0]?.requestedJlcPartNumber).toBe("C1")
})
