import { expect, test } from "bun:test"
import {
  fabricationFilePatterns,
  findFabricationFile,
} from "lib/fabrication-files/find-fabrication-files"
import { parseExcellonDrill } from "lib/fabrication-files/parse-excellon-drill"
import { getQuoteInputsFromFabricationFiles } from "lib/get-quote-inputs-from-fabrication-files"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

test("parseExcellonDrill handles T0/T00 tool unload before M30", () => {
  const drill = [
    "M48",
    "METRIC",
    "T1C0.300",
    "%",
    "T1",
    "X10.0Y5.0",
    "T0",
    "M30",
  ].join("\n")

  expect(parseExcellonDrill(drill)).toEqual([
    { diameterMm: 0.3, x: 10, y: 5, slotEnd: null },
  ])
})

test("parseExcellonDrill rejects hits after T0 tool unload", () => {
  const drill = [
    "M48",
    "METRIC",
    "T1C0.300",
    "%",
    "T1",
    "T0",
    "X10.0Y5.0",
  ].join("\n")

  expect(() => parseExcellonDrill(drill)).toThrow(
    "Drill file has a hit before any tool is selected",
  )
})

test("parseExcellonDrill parses single-line inline G85 slots and feed/speed tool definitions", () => {
  const drill = [
    "M48",
    "INCH",
    "METRIC,TZ",
    "T01F00S00C0.800",
    "%",
    "T01",
    "X2.0Y8.0G85X4.0Y8.0",
    "T00",
    "M30",
  ].join("\n")

  expect(parseExcellonDrill(drill)).toEqual([
    { diameterMm: 0.8, x: 2, y: 8, slotEnd: { x: 4, y: 8 } },
  ])
})

test("fabricationFilePatterns match project-prefixed and nested KiCad top/paste gerbers", () => {
  const files = {
    "gerbers/my-board-Edge_Cuts.gbr": gerber(
      "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX10000000Y0D01*\nX10000000Y10000000D01*\nX0Y10000000D01*\nX0Y0D01*",
    ),
    "gerbers/my-board-F_Cu.gbr": gerber(
      "%ADD10C,1.6*%\nD10*\nX5000000Y5000000D03*",
    ),
    "gerbers/my-board-F_Paste.gbr": gerber(
      "%ADD10C,1.6*%\nD10*\nX5000000Y5000000D03*",
    ),
    "gerbers/my-board-B_Paste.gbr": gerber(
      "%ADD10C,1.6*%\nD10*\nX3000000Y8000000D03*",
    ),
    "gerbers/my-board-PTH.drl":
      "M48\nMETRIC\nT1C1.0\nT2C0.8\n%\nT1\nX5.0Y5.0\nT2\nX2.0Y8.0G85X4.0Y8.0\nT0\nM30\n",
    "bom.csv": "Designator,Comment,Value,Footprint,JLCPCB Part #\nJ1,,,,C1\n",
    "pick_and_place.csv":
      "Designator,Mid X,Mid Y,Layer,Rotation\nJ1,5.0,5.0,top,0\n",
  }

  expect(
    findFabricationFile(files, fabricationFilePatterns.topCopper),
  ).toBeDefined()
  expect(
    findFabricationFile(files, fabricationFilePatterns.topPaste),
  ).toBeDefined()
  expect(
    findFabricationFile(files, fabricationFilePatterns.bottomPaste),
  ).toBeDefined()

  const inputs = getQuoteInputsFromFabricationFiles(files)
  expect(inputs.warnings).toEqual([])
  expect(inputs.features.smtJointsPerBoard).toBe(1)
  expect(inputs.features.holeCount).toBe(2)
})
