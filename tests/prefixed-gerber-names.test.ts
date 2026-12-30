import { expect, test } from "bun:test"
import { getQuoteInputsFromFabricationFiles } from "lib/index"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

const outline = gerber(
  "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX20000000Y0D01*\nX20000000Y10000000D01*\nX0Y10000000D01*\nX0Y0D01*",
)
const topCopper = gerber(
  "%ADD10C,0.6*%\nD10*\nX5000000Y5000000D03*\n%ADD11C,0.2*%\nD11*\nX2000000Y2000000D02*\nX8000000Y2000000D01*",
)
const bottomCopper = gerber("%ADD10C,0.6*%\nD10*\nX5000000Y5000000D03*")
const topPaste = gerber(
  "%ADD10C,1.0*%\nD10*\nX2000000Y2000000D03*\nX4000000Y2000000D03*",
)
const bottomPaste = gerber("%ADD10C,1.0*%\nD10*\nX9000000Y8000000D03*")
const drill = "M48\nMETRIC\nT1C0.3\n%\nT1\nX5.0Y5.0\nM30\n"
const bom =
  "Designator,Comment,Value,Footprint,JLCPCB Part #\nR1,10k,10k,0402,C25744\n"
const cpl = "Designator,Mid X,Mid Y,Layer,Rotation\nR1,3.0,2.0,top,0\n"

test("matches KiCad project-prefixed F_Cu, F_Paste, and B_Paste Gerbers", () => {
  const inputs = getQuoteInputsFromFabricationFiles({
    "motor_driver-Edge_Cuts.gbr": outline,
    "motor_driver-F_Cu.gbr": topCopper,
    "motor_driver-B_Cu.gbr": bottomCopper,
    "motor_driver-F_Paste.gbr": topPaste,
    "motor_driver-B_Paste.gbr": bottomPaste,
    "motor_driver-PTH.drl": drill,
    "motor_driver-bom.csv": bom,
    "motor_driver-top-pos.csv": cpl,
  })

  expect(inputs.features.widthMm).toBe(20)
  expect(inputs.features.heightMm).toBe(10)
  expect(inputs.features.numLayers).toBe(2)
  expect(inputs.features.viaSizes).toEqual([
    { holeDiameterMm: 0.3, padDiameterMm: 0.6 },
  ])
  expect(inputs.features.smtJointsPerBoard).toBe(2)
  expect(inputs.warnings).toEqual([
    "1 paste openings on the bottom are not on a through-hole pin and no parts are placed there; not counted as joints",
  ])
})

test("matches F_Cu, F_Paste, and B_Paste inside nested bundle paths", () => {
  const inputs = getQuoteInputsFromFabricationFiles({
    "gerbers/Edge_Cuts.gbr": outline,
    "gerbers/F_Cu.gbr": topCopper,
    "gerbers/B_Cu.gbr": bottomCopper,
    "gerbers/F_Paste.gbr": topPaste,
    "gerbers/B_Paste.gbr": bottomPaste,
    "gerbers/drill.drl": drill,
    "bom.csv": bom,
    "pick_and_place.csv": cpl,
  })

  expect(inputs.features.numLayers).toBe(2)
  expect(inputs.features.smtJointsPerBoard).toBe(2)
  expect(inputs.features.viaSizes).toEqual([
    { holeDiameterMm: 0.3, padDiameterMm: 0.6 },
  ])
})

test("does not match non-front copper layers ending in F_Cu such as RF_Cu.gbr", () => {
  expect(() =>
    getQuoteInputsFromFabricationFiles({
      "Edge_Cuts.gbr": outline,
      "RF_Cu.gbr": topCopper,
      "B_Cu.gbr": bottomCopper,
    }),
  ).toThrow("No top copper (F_Cu) gerber found")
})
