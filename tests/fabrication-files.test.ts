import { expect, test } from "bun:test"
import { getQuoteInputsFromFabricationFiles } from "lib/index"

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

test("mixed Excellon tools give the same via and paste results as separate drill files", () => {
  const files = createFiles("X5000000Y5000000D03*\nX8000000Y2000000D03*")
  const separate = getQuoteInputsFromFabricationFiles({
    ...files,
    "drill-L1-L2.drl": "M48\nMETRIC\nT1C0.3\n%\nT1\nX5.0Y5.0\nM30",
    "board-NPTH.drl": "M48\nMETRIC\nT1C0.3\n%\nT1\nX8.0Y2.0\nM30",
  })
  const mixed = getQuoteInputsFromFabricationFiles({
    ...files,
    "drill-L1-L2.drl": `M48
; #@! TF.FileFunction,MixedPlating,1,2
METRIC
; #@! TA.AperFunction,Plated,PTH,ViaDrill
T1C0.3
; #@! TA.AperFunction,NonPlated,NPTH,ComponentDrill
T2C0.3
%
T02
X8.0Y2.0
T01
X5.0Y5.0
M30`,
  })
  expect(mixed.features.holeCount).toBe(2)
  expect(mixed.features.viaCount).toBe(1)
  expect(mixed.features.smallestVia).toEqual({
    holeDiameterMm: 0.3,
    padDiameterMm: 1.6,
  })
  expect(mixed.warnings).toHaveLength(1)
  expect(mixed).toEqual(separate)
})

test("clearing a tool attribute restores the file default for the next tool", () => {
  const { features } = getQuoteInputsFromFabricationFiles({
    ...createFiles(""),
    "drill-L1-L2.drl": `M48
METRIC
; #@! TA.AperFunction,NonPlated,NPTH,ComponentDrill
T1C0.3
; #@! TD
T2C0.4
%
T1
X8.0Y2.0
T2
X5.0Y5.0
M30`,
  })
  expect(features.holeCount).toBe(2)
  expect(features.viaCount).toBe(1)
  expect(features.smallestVia?.holeDiameterMm).toBe(0.4)
})

test("a file-level NonPlated header still excludes untagged holes and slots", () => {
  const { features, warnings } = getQuoteInputsFromFabricationFiles({
    ...createFiles("X3000000Y8000000D03*"),
    "drill-L1-L2.drl": `M48
; #@! TF.FileFunction,NonPlated,1,2,NPTH
METRIC
T1C0.3
%
T1
X5.0Y5.0
X2.0Y8.0
G85X4.0Y8.0
M30`,
  })
  expect(features.holeCount).toBe(2)
  expect(features.viaCount).toBe(0)
  expect(warnings).toHaveLength(1)
})
