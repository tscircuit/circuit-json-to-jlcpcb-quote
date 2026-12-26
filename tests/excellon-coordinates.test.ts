import { expect, test } from "bun:test"
import { parseExcellonDrill } from "lib/fabrication-files/parse-excellon-drill"
import { getQuoteInputsFromFabricationFiles } from "lib/index"

// KiCad's Excellon writer can encode the same via at (12.5, -3.75) mm
// four ways. The Gerber pad stays put when the drill export setting changes.
const gerber = (commands: string) =>
  `%FSLAX46Y46*%\n%MOMM*%\n${commands}\nM02*\n`

const viaFiles = (format: string, units: string, hit: string) => ({
  "Edge_Cuts.gbr": gerber(
    "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX20000000Y0D01*\nX20000000Y-10000000D01*\nX0Y-10000000D01*\nX0Y0D01*",
  ),
  "F_Cu.gbr": gerber("%ADD10C,0.6*%\nD10*\nX12500000Y-3750000D03*"),
  "B_Cu.gbr": gerber("%ADD10C,0.6*%\nD10*\nX12500000Y-3750000D03*"),
  "board-PTH.drl": `M48
; FORMAT={${format}}
FMAT,2
${units}
T1C0.300
%
G90
G05
T1
${hit}
M30
`,
})

for (const [format, units, hit] of [
  ["-:-/ absolute / metric / decimal", "METRIC", "X12.5Y-3.75"],
  [
    "3:3/ absolute / metric / suppress leading zeros",
    "METRIC,TZ",
    "X12500Y-3750",
  ],
  [
    "3:3/ absolute / metric / suppress trailing zeros",
    "METRIC,LZ",
    "X0125Y-00375",
  ],
  ["3:3/ absolute / metric / keep zeros", "METRIC", "X012500Y-003750"],
] as const) {
  test(`matches the via to its copper pad with KiCad ${format}`, () => {
    const { features } = getQuoteInputsFromFabricationFiles(
      viaFiles(format, units, hit),
    )
    expect(features.holeCount).toBe(1)
    expect(features.viaCount).toBe(1)
    expect(features.viaSizes).toEqual([
      { holeDiameterMm: 0.3, padDiameterMm: 0.6 },
    ])
  })
}

test("restores omitted trailing zeros before converting inch coordinates to mm", () => {
  const [hit] = parseExcellonDrill(
    "M48\n; FORMAT={2:4/ absolute / inch / suppress trailing zeros}\nINCH,LZ\nT1C0.01\n%\nT1\nX00125Y-0025\nM30",
  )
  expect(hit?.x).toBeCloseTo(3.175, 6)
  expect(hit?.y).toBeCloseTo(-6.35, 6)
  expect(hit?.diameterMm).toBeCloseTo(0.254, 6)
})

test("uses the declared precision at both ends of an existing two-line slot", () => {
  expect(
    parseExcellonDrill(
      "M48\n; FORMAT={2:5/ absolute / metric / suppress leading zeros}\nMETRIC,TZ\nT1C0.8\n%\nT1\nX125000Y-250000\nG85X375000Y-250000\nM30",
    ),
  ).toEqual([
    { x: 1.25, y: -2.5, diameterMm: 0.8, slotEnd: { x: 3.75, y: -2.5 } },
  ])
})

test("keeps explicit decimals and does not guess precision from LZ/TZ alone", () => {
  for (const [header, hit] of [
    ["METRIC", "X12Y-3"],
    ["METRIC,TZ", "X12Y-3"],
    ["METRIC,LZ", "X12Y-3"],
    [
      "; FORMAT={3:3/ absolute / metric / suppress leading zeros}\nMETRIC,TZ",
      "X12.0Y-3.0",
    ],
  ]) {
    expect(
      parseExcellonDrill(`M48\n${header}\nT1C1.0\n%\nT1\n${hit}\nM30`),
    ).toEqual([{ x: 12, y: -3, diameterMm: 1, slotEnd: null }])
  }
})

const fixedFormat = "; FORMAT={3:3/ absolute / metric / suppress leading zeros}"

test("only a complete FORMAT line in the drill header can set precision", () => {
  const commands = "T1C0.3\n%\nG90\nG05\nT1\nX12Y-3\nM30"
  for (const drill of [
    `M48\n${fixedFormat} (example only)\nMETRIC\n${commands}`,
    `M48\n;\nFORMAT={3:3/ absolute / metric / keep zeros}\nMETRIC\n${commands}`,
    `M48\nMETRIC\n${commands.replace("%", `%\n${fixedFormat}`)}`,
    `M48\nMETRIC\nT1C0.3\nG90\n${fixedFormat}\nT1\nX12Y-3\nM30`,
    `${fixedFormat}\nM48\nMETRIC\n${commands}`,
    `M48\nMETRIC\n${commands}\n${fixedFormat}`,
  ]) {
    expect(parseExcellonDrill(drill)[0]).toMatchObject({ x: 12, y: -3 })
  }
})

test("conflicting FORMAT, unit or zero declarations preserve plain coordinates", () => {
  for (const header of [
    `${fixedFormat}\n; FORMAT={2:4/ absolute / metric / keep zeros}\nMETRIC`,
    `${fixedFormat}\n; FORMAT={-:-/ absolute / metric / decimal}\nMETRIC`,
    `${fixedFormat.replace("metric", "inch")}\nMETRIC,TZ`,
    `${fixedFormat}\nMETRIC,LZ`,
    `${fixedFormat.replace("leading", "trailing")}\nMETRIC,TZ`,
    `${fixedFormat}\nMETRIC,LZ\nMETRIC,TZ`,
  ]) {
    expect(
      parseExcellonDrill(`M48\n${header}\nT1C0.3\n%\nT1\nX12Y-3\nM30`)[0],
    ).toMatchObject({ x: 12, y: -3 })
  }
})

test("matching declarations and CRLF preserve fixed-point drill coordinates", () => {
  const header = `${fixedFormat}\n${fixedFormat.replace("3:3/", "3:3 /")}`
  const drill = `M48\n${header}\nMETRIC,TZ\nT1C0.3\n%\nT1\nX12500Y-3750\nM30\n; FORMAT={-:-/ absolute / metric / decimal}`
  expect(parseExcellonDrill(drill.replaceAll("\n", "\r\n"))[0]).toMatchObject({
    x: 12.5,
    y: -3.75,
  })
})
