import { expect, test } from "bun:test"
import { getPasteOpeningsFromGerber } from "lib/fabrication-files/get-paste-openings"
import {
  getQuoteInputsFromFabricationFiles,
  quoteFabricationFiles,
} from "lib/index"
import {
  createFakeFetch,
  createFootprintShapes,
} from "./fixtures/create-fake-fetch"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

const regionRect = (
  x1: number | string,
  y1: number | string,
  x2: number | string,
  y2: number | string,
) =>
  [
    "G36*",
    `X${x1}Y${y1}D02*`,
    `X${x2}Y${y1}D01*`,
    `X${x2}Y${y2}D01*`,
    `X${x1}Y${y2}D01*`,
    `X${x1}Y${y1}D01*`,
    "G37*",
  ].join("\n")

const fakeFetch = createFakeFetch({
  components: {
    C1: {
      mfr: "TEST-PART",
      package: "0402",
      is_basic: true,
      is_preferred: false,
      stock: 1000,
      price: 0.01,
    },
  },
  footprintShapes: {
    C1: createFootprintShapes({ smt: 2, throughHole: 0 }),
  },
})

const createBaseFiles = ({
  topPaste,
  bottomPaste,
  pickAndPlaceRows,
}: {
  topPaste: string
  bottomPaste: string
  pickAndPlaceRows: string
}) => ({
  "Edge_Cuts.gbr": gerber(
    "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX20000000Y0D01*\nX20000000Y20000000D01*\nX0Y20000000D01*\nX0Y0D01*",
  ),
  "F_Cu.gbr": gerber("%ADD10C,1.6*%\nD10*\nX5000000Y5000000D03*"),
  "F_Paste.gbr": topPaste,
  "B_Paste.gbr": bottomPaste,
  "drill-L1-L2.drl":
    "M48\nMETRIC\nT1C1.0\nT2C0.8\n%\nT1\nX5.0Y5.0\nT2\nX2.0Y8.0\nG85X4.0Y8.0\nM30\n",
  "bom.csv": "Designator,Comment,Value,Footprint,JLCPCB Part #\nR1,,,,C1\n",
  "pick_and_place.csv": `Designator,Mid X,Mid Y,Layer,Rotation\n${pickAndPlaceRows}`,
})

test("counts dark G36/G37 paste regions alongside D03 flashes and ignores LPC cutouts", async () => {
  const topPaste = [
    "%FSLAX45Y46*%",
    "%MOIN*%",
    "%MOMM*%",
    "%ADD10C,0.8*%",
    "D10*",
    "%LPD*%",
    // Dark polygon paste opening at (10, 4) with explicit + signs and 5/6 decimals.
    regionRect("+900000", "+3000000", "+1100000", "+5000000"),
    // Clear inner cutout hole inside the same paste region must not add a joint.
    "%LPC*%",
    regionRect(950000, 3500000, 1050000, 4500000),
    // Restore dark polarity and emit a normal D03 flash opening at (14, 4).
    "%LPD*%",
    "X+1400000Y+4000000D03*",
    // A second dark G36/G37 region opening at (16, 4).
    regionRect(1500000, 3000000, 1700000, 5000000),
    "M02*",
  ].join("\n")
  const bottomPaste = gerber(
    [
      "%LPD*%",
      // One bottom-side G36/G37 paste region opening at (6, 12).
      regionRect(5000000, 11000000, 7000000, 13000000),
      // Clear flash under LPC must be ignored.
      "%LPC*%",
      "X8000000Y12000000D03*",
    ].join("\n"),
  )

  expect(getPasteOpeningsFromGerber(topPaste)).toEqual([
    { x: 10, y: 4 },
    { x: 14, y: 4 },
    { x: 16, y: 4 },
  ])
  expect(getPasteOpeningsFromGerber(bottomPaste)).toEqual([{ x: 6, y: 12 }])

  // Verify %MOIN*% converts coordinates to mm before %MOMM*% resets them.
  const inchRegion = [
    "%FSLAX46Y46*%",
    "%MOIN*%",
    "%LPD*%",
    regionRect(1000000, 2000000, 3000000, 4000000),
    "M02*",
  ].join("\n")
  expect(getPasteOpeningsFromGerber(inchRegion)).toEqual([
    { x: 2 * 25.4, y: 3 * 25.4 },
  ])

  const files = createBaseFiles({
    topPaste,
    bottomPaste,
    pickAndPlaceRows: "R1,10.0,4.0,top,0\nR2,6.0,12.0,bottom,0\n",
  })
  const inputs = getQuoteInputsFromFabricationFiles(files)
  expect(inputs.features.sidesWithComponents).toEqual(["top", "bottom"])
  expect(inputs.features.smtJointsPerBoard).toBe(4)

  const quote = await quoteFabricationFiles({
    files,
    options: { quantity: 5, assembledQuantity: 2, fetch: fakeFetch },
  })
  const smtPlacement = quote.lineItems.find(
    (item) => item.key === "smt_placement",
  )
  expect(smtPlacement?.label).toBe("SMT placement (8 joints)")
})

test("bottom G36/G37 region paste checks through-hole alignment and flags stray openings", () => {
  const onPinAndSlot = createBaseFiles({
    topPaste: gerber(
      "%LPD*%\n" + regionRect(1000000, 1000000, 2000000, 2000000),
    ),
    bottomPaste: gerber(
      [
        "%LPD*%",
        // Centered on the round plated pin at (5, 5).
        regionRect(4000000, 4000000, 6000000, 6000000),
        // Centered on the plated slot from (2, 8) to (4, 8).
        regionRect(2000000, 7000000, 4000000, 9000000),
      ].join("\n"),
    ),
    pickAndPlaceRows: "R1,1.5,1.5,top,0\n",
  })
  const aligned = getQuoteInputsFromFabricationFiles(onPinAndSlot)
  expect(aligned.warnings).toEqual([])
  expect(aligned.features.smtJointsPerBoard).toBe(1)

  const withStrayRegion = createBaseFiles({
    topPaste: gerber(
      "%LPD*%\n" + regionRect(1000000, 1000000, 2000000, 2000000),
    ),
    bottomPaste: gerber(
      [
        "%LPD*%",
        regionRect(4000000, 4000000, 6000000, 6000000),
        // Away from any plated hit: centered at (15, 15).
        regionRect(14000000, 14000000, 16000000, 16000000),
      ].join("\n"),
    ),
    pickAndPlaceRows: "R1,1.5,1.5,top,0\n",
  })
  const stray = getQuoteInputsFromFabricationFiles(withStrayRegion)
  expect(stray.warnings).toEqual([
    "1 paste openings on the bottom are not on a through-hole pin and no parts are placed there; not counted as joints",
  ])
  expect(stray.features.smtJointsPerBoard).toBe(1)
})
