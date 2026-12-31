import { expect, test } from "bun:test"
import { getQuoteInputsFromFabricationFiles } from "lib/index"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

const createBoardFiles = (drill: string, bottomPasteFlashes: string) => ({
  "Edge_Cuts.gbr": gerber(
    "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX15000000Y0D01*\nX15000000Y10000000D01*\nX0Y10000000D01*\nX0Y0D01*",
  ),
  // Round pad for the 0.3mm via at (5, 5), and an obround pad for the plated slot at (3, 8).
  "F_Cu.gbr": gerber(
    "%ADD10C,0.6*%\nD10*\nX5000000Y5000000D03*\n%ADD11O,2.6X1.1*%\nD11*\nX3000000Y8000000D03*",
  ),
  "F_Paste.gbr": gerber("%ADD10C,1.2*%\nD10*\nX3000000Y8000000D03*"),
  "B_Paste.gbr": gerber(`%ADD10C,1.2*%\nD10*\n${bottomPasteFlashes}`),
  "drill-L1-L2.drl": drill,
  "bom.csv": "Designator,Comment,Value,Footprint,JLCPCB Part #\nJ1,,,,C1\n",
  "pick_and_place.csv":
    "Designator,Mid X,Mid Y,Layer,Rotation\nJ1,3.0,8.0,top,0\n",
})

test("parses inline Excellon G85 slots without false paste warnings or via crashes", () => {
  // Matches circuit-json-to-gerber >= v0.0.131 and KiCad single-line G85 format:
  // T1 is a 0.3mm round via at (5, 5); T2 is a 0.4mm-wide plated slot from (2, 8) to (4, 8)
  // (below maxViaHoleMm so it would crash getViaSizes if misclassified as a round via).
  const drill = [
    "M48",
    "METRIC",
    "T1C0.3",
    "T2C0.4",
    "%",
    "T1",
    "X5.0000Y5.0000",
    "T2",
    "X2.0000Y8.0000G85X4.0000Y8.0000",
    "M30",
  ].join("\n")

  // Bottom paste sits at the midpoint (3, 8) of the slot from (2, 8) to (4, 8).
  const inputs = getQuoteInputsFromFabricationFiles(
    createBoardFiles(drill, "X3000000Y8000000D03*"),
  )

  expect(inputs.warnings).toEqual([])
  expect(inputs.features.holeCount).toBe(2)
  expect(inputs.features.viaCount).toBe(1)
  expect(inputs.features.viaSizes).toEqual([
    { holeDiameterMm: 0.3, padDiameterMm: 0.6 },
  ])
})

test("handles KiCad T0 / T00 tool unload command before M30", () => {
  const drill = [
    "M48",
    "METRIC",
    "T1C0.3",
    "%",
    "T1",
    "X5.0Y5.0",
    "T0",
    "M30",
  ].join("\n")

  const inputs = getQuoteInputsFromFabricationFiles(createBoardFiles(drill, ""))
  expect(inputs.features.holeCount).toBe(1)
  expect(inputs.features.viaCount).toBe(1)
})

test("rejects drill hits issued after T0 unloads the active tool", () => {
  const drill = [
    "M48",
    "METRIC",
    "T1C0.3",
    "%",
    "T1",
    "X5.0Y5.0",
    "T0",
    "X6.0Y6.0",
    "M30",
  ].join("\n")

  expect(() =>
    getQuoteInputsFromFabricationFiles(createBoardFiles(drill, "")),
  ).toThrow("Drill file has a hit before any tool is selected")
})
