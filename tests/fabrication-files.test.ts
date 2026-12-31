import { expect, test } from "bun:test"
import { summarizeGerber } from "lib/fabrication-files/summarize-gerber"
import {
  getQuoteInputsFromFabricationFiles,
  quoteFabricationFiles,
} from "lib/index"
import assert from "node:assert/strict"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

/** A 10x10mm board with one top-side through-hole part, J1, at (5, 5) */
const createFiles = (bottomPasteFlashes: string) => ({
  "Edge_Cuts.gbr": gerber(
    "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX10000000Y0D01*\nX10000000Y10000000D01*\nX0Y10000000D01*\nX0Y0D01*",
  ),
  "F_Cu.gbr": gerber("%ADD10C,1.6*%\nD10*\nX5000000Y5000000D03*"),
  "F_Paste.gbr": gerber("%ADD10C,1.6*%\nD10*\nX5000000Y5000000D03*"),
  "B_Paste.gbr": gerber(`%ADD10C,1.6*%\nD10*\n${bottomPasteFlashes}`),
  // A round pin at (5, 5) and a slot from (2, 8) to (4, 8).
  "drill-L1-L2.drl":
    "M48\nMETRIC\nT1C1.0\nT2C0.8\n%\nT1\nX5.0Y5.0\nT2\nX2.0Y8.0\nG85X4.0Y8.0\nM30\n",
  "bom.csv": "Designator,Comment,Value,Footprint,JLCPCB Part #\nJ1,,,,C1\n",
  "pick_and_place.csv":
    "Designator,Mid X,Mid Y,Layer,Rotation\nJ1,5.0,5.0,top,0\n",
})

test("bottom paste on through-hole pins and slots draws no warning", () => {
  const inputs = getQuoteInputsFromFabricationFiles(
    // On the round pin, and in the middle of the slot.
    createFiles("X5000000Y5000000D03*\nX3000000Y8000000D03*"),
  )
  expect(inputs.warnings).toEqual([])
  expect(inputs.features.sidesWithComponents).toEqual(["top"])
  expect(inputs.features.smtJointsPerBoard).toBe(1)
})

test("bottom paste away from any pin is reported", () => {
  const inputs = getQuoteInputsFromFabricationFiles(
    createFiles("X5000000Y5000000D03*\nX8000000Y2000000D03*"),
  )
  expect(inputs.warnings).toEqual([
    "1 paste openings on the bottom are not on a through-hole pin and no parts are placed there; not counted as joints",
  ])
})

test("placements require a usable BOM unless bare PCBs are requested", async () => {
  const { "bom.csv": bom, ...withoutBom } = createFiles("")
  const invalid = { ...withoutBom, "bom.csv": bom.replace("Designator", "Ref") }
  for (const files of [withoutBom, invalid]) {
    for (const assembly of ["auto", "economic", "standard"] as const) {
      await assert.rejects(
        quoteFabricationFiles({ files, options: { assembly } }),
        /without a usable BOM/,
      )
    }
    const bare = await quoteFabricationFiles({
      files,
      options: { assembly: "none" },
    })
    assert.equal(bare.order.assembly, "none")
  }
})

test("pen-up D02 moves outside the board outline do not inflate dimensions", () => {
  // A 40x30mm outline at (100, 50)..(140, 80), parked at (0, 0) before and after.
  const outlineGerber = gerber(
    [
      "%ADD10C,0.05*%",
      "D10*",
      "X0Y0D02*",
      "X100000000Y50000000D02*",
      "X140000000Y50000000D01*",
      "X140000000Y80000000D01*",
      "X100000000Y80000000D01*",
      "X100000000Y50000000D01*",
      "X0Y0D02*",
    ].join("\n"),
  )

  const outline = summarizeGerber(outlineGerber)
  expect(outline.minX).toBe(100)
  expect(outline.maxX).toBe(140)
  expect(outline.minY).toBe(50)
  expect(outline.maxY).toBe(80)

  const inputs = getQuoteInputsFromFabricationFiles({
    "Edge_Cuts.gbr": outlineGerber,
    "F_Cu.gbr": gerber("%ADD10C,1.6*%\nD10*\nX120000000Y65000000D03*"),
    "drill-L1-L2.drl": "M48\nMETRIC\nT1C1.0\n%\nT1\nX120.0Y65.0\nM30\n",
    "bom.csv": "Designator,Comment,Value,Footprint,JLCPCB Part #\n",
    "pick_and_place.csv": "Designator,Mid X,Mid Y,Layer,Rotation\n",
  })
  expect(inputs.features.widthMm).toBe(40)
  expect(inputs.features.heightMm).toBe(30)
})

test("D02-only gerber leaves bounds empty and G36 region draws still update bounds", () => {
  const empty = summarizeGerber(
    gerber("%ADD10C,0.05*%\nD10*\nX10000000Y20000000D02*"),
  )
  expect(empty.minX).toBe(Number.POSITIVE_INFINITY)
  expect(empty.maxX).toBe(Number.NEGATIVE_INFINITY)
  expect(empty.minY).toBe(Number.POSITIVE_INFINITY)
  expect(empty.maxY).toBe(Number.NEGATIVE_INFINITY)

  // A 2x4mm copper region at (10, 20)..(12, 24) outlined with D01 inside G36..G37.
  const region = summarizeGerber(
    gerber(
      [
        "%ADD10C,0.2*%",
        "D10*",
        "G36*",
        "X10000000Y20000000D02*",
        "X12000000Y20000000D01*",
        "X12000000Y24000000D01*",
        "X10000000Y24000000D01*",
        "X10000000Y20000000D01*",
        "G37*",
      ].join("\n"),
    ),
  )
  expect(region.minX).toBe(10)
  expect(region.maxX).toBe(12)
  expect(region.minY).toBe(20)
  expect(region.maxY).toBe(24)
  expect(region.minDrawWidthMm).toBeNull()
})

test("MOMM resets units after MOIN and FSLA parses distinct X and Y decimals", () => {
  const mmAfterInch = summarizeGerber(
    [
      "%FSLAX45Y45*%",
      "%MOIN*%",
      "%MOMM*%",
      "%ADD10C,0.2*%",
      "D10*",
      "X0Y0D02*",
      "X200000Y500000D01*",
      "M02*",
    ].join("\n"),
  )
  // 200000 / 1e5 = 2mm in X, 500000 / 1e5 = 5mm in Y.
  expect(mmAfterInch.minX).toBe(0)
  expect(mmAfterInch.maxX).toBe(2)
  expect(mmAfterInch.minY).toBe(0)
  expect(mmAfterInch.maxY).toBe(5)

  const distinctDecimals = summarizeGerber(
    [
      "%FSLAX45Y46*%",
      "%MOMM*%",
      "%ADD10C,0.2*%",
      "D10*",
      "X0Y0D02*",
      "X400000Y6000000D01*",
      "M02*",
    ].join("\n"),
  )
  // X scaled by 1e5 and Y scaled by 1e6.
  expect(distinctDecimals.minX).toBe(0)
  expect(distinctDecimals.maxX).toBe(4)
  expect(distinctDecimals.minY).toBe(0)
  expect(distinctDecimals.maxY).toBe(6)
})
