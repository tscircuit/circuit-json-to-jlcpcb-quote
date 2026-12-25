import { expect, test } from "bun:test"
import {
  type CircuitJson,
  convertCircuitJsonToJlcpcbQuote,
  getQuoteInputsFromFabricationFiles,
} from "lib/index"

const gerber = (body: string) => `%FSLAX46Y46*%\n%MOMM*%\n${body}\nM02*\n`

const outline20x20 = gerber(
  "%ADD10C,0.05*%\nD10*\nX0Y0D02*\nX20000000Y0D01*\nX20000000Y20000000D01*\nX0Y20000000D01*\nX0Y0D01*",
)

const fourLayerBoard: CircuitJson[number] = {
  type: "pcb_board",
  pcb_board_id: "pcb_board_0",
  center: { x: 0, y: 0 },
  width: 70,
  height: 70,
  thickness: 1.6,
  num_layers: 4,
  material: "fr4",
}

test("quotes a 4-layer Circuit JSON with buried and bottom-side blind vias", async () => {
  const circuitJson: CircuitJson = [
    fourLayerBoard,
    {
      type: "pcb_via",
      pcb_via_id: "via_blind_top",
      x: -5,
      y: 0,
      hole_diameter: 0.3,
      outer_diameter: 0.5,
      layers: ["top", "inner1"],
    },
    {
      type: "pcb_via",
      pcb_via_id: "via_buried",
      x: 0,
      y: 0,
      hole_diameter: 0.2,
      outer_diameter: 0.35,
      layers: ["inner1", "inner2"],
    },
    {
      type: "pcb_via",
      pcb_via_id: "via_blind_bottom",
      x: 5,
      y: 0,
      hole_diameter: 0.25,
      outer_diameter: 0.4,
      layers: ["inner2", "bottom"],
    },
  ]

  const quote = await convertCircuitJsonToJlcpcbQuote({
    circuitJson,
    assembly: "none",
  })

  expect(quote.features.viaCount).toBe(3)
  expect(quote.features.smallestVia).toEqual({
    holeDiameterMm: 0.2,
    padDiameterMm: 0.35,
  })
  expect(quote.features.viaSizes).toEqual([
    { holeDiameterMm: 0.2, padDiameterMm: 0.35 },
    { holeDiameterMm: 0.25, padDiameterMm: 0.4 },
    { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
  ])
  expect(quote.additionalFees.map((fee) => [fee.key, fee.cost])).toEqual([
    ["four_wire_kelvin_test", 16.87],
    ["very_small_via", 17.15],
  ])
})

test("ignores an overlapping top-layer SMT pad when sizing a bottom-side blind via", async () => {
  const circuitJson: CircuitJson = [
    fourLayerBoard,
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "top_bga_pad",
      shape: "circle",
      x: 4,
      y: -3,
      radius: 0.3,
      layer: "top",
    },
    {
      type: "pcb_via",
      pcb_via_id: "bottom_blind_via",
      x: 4,
      y: -3,
      hole_diameter: 0.2,
      outer_diameter: 0.38,
      layers: ["inner2", "bottom"],
    },
  ]

  const quote = await convertCircuitJsonToJlcpcbQuote({
    circuitJson,
    assembly: "none",
  })

  expect(quote.features.viaSizes).toEqual([
    { holeDiameterMm: 0.2, padDiameterMm: 0.38 },
  ])
  expect(quote.additionalFees.map((fee) => [fee.key, fee.cost])).toEqual([
    ["four_wire_kelvin_test", 16.87],
    ["very_small_via", 17.15],
  ])
})

test("uses the via barrel pad rather than a larger concentric SMD pad on via-in-pad", async () => {
  const circuitJson: CircuitJson = [
    fourLayerBoard,
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "top_bga_pad",
      shape: "circle",
      x: 0,
      y: 0,
      radius: 0.3,
      layer: "top",
    },
    {
      type: "pcb_via",
      pcb_via_id: "through_via_in_pad",
      x: 0,
      y: 0,
      hole_diameter: 0.2,
      outer_diameter: 0.38,
      layers: ["top", "bottom"],
    },
  ]

  const quote = await convertCircuitJsonToJlcpcbQuote({
    circuitJson,
    assembly: "none",
  })

  expect(quote.features.viaSizes).toEqual([
    { holeDiameterMm: 0.2, padDiameterMm: 0.38 },
  ])
  expect(quote.additionalFees.map((fee) => [fee.key, fee.cost])).toEqual([
    ["four_wire_kelvin_test", 16.87],
    ["very_small_via", 17.15],
  ])
})

test("resolves KiCad named-span and Protel inner-layer bundles without X2 headers", () => {
  const kicadInputs = getQuoteInputsFromFabricationFiles({
    "Edge_Cuts.gbr": outline20x20,
    "B_Cu.gbr": gerber("%ADD10C,0.40*%\nD10*\nX8000000Y6000000D03*"),
    "In2_Cu.gbr": gerber(
      "%ADD10C,0.35*%\n%ADD11C,0.40*%\nD10*\nX3000000Y4000000D03*\nD11*\nX8000000Y6000000D03*",
    ),
    "In1_Cu.gbr": gerber("%ADD10C,0.35*%\nD10*\nX3000000Y4000000D03*"),
    "F_Cu.gbr": gerber("%ADD10C,0.60*%\nD10*\nX8000000Y6000000D03*"),
    "board-In1_Cu-In2_Cu.drl": "M48\nMETRIC\nT1C0.20\n%\nT1\nX3.0Y4.0\nM30\n",
    "board-In2.Cu-B.Cu.drl": "M48\nMETRIC\nT1C0.25\n%\nT1\nX8.0Y6.0\nM30\n",
  })
  expect(kicadInputs.features.viaSizes).toEqual([
    { holeDiameterMm: 0.2, padDiameterMm: 0.35 },
    { holeDiameterMm: 0.25, padDiameterMm: 0.4 },
  ])

  const protelInputs = getQuoteInputsFromFabricationFiles({
    "board.gko": outline20x20,
    "board.gbl": gerber("%ADD10C,0.42*%\nD10*\nX7000000Y7000000D03*"),
    "board.g2": gerber(
      "%ADD10C,0.36*%\n%ADD11C,0.42*%\nD10*\nX2000000Y2000000D03*\nD11*\nX7000000Y7000000D03*",
    ),
    "board.g1": gerber("%ADD10C,0.36*%\nD10*\nX2000000Y2000000D03*"),
    "board.gtl": gerber(""),
    "board.drl":
      "M48\nMETRIC\nT1C0.20\nT2C0.25\n%\nT1\nX2.0Y2.0\nT2\nX7.0Y7.0\nM30\n",
  })
  expect(protelInputs.features.viaSizes).toEqual([
    { holeDiameterMm: 0.2, padDiameterMm: 0.36 },
    { holeDiameterMm: 0.25, padDiameterMm: 0.42 },
  ])
})

test("throws when a via has no round pad on any copper layer in its drill span", () => {
  expect(() =>
    getQuoteInputsFromFabricationFiles({
      "Edge_Cuts.gbr": outline20x20,
      "F_Cu.gbr": gerber("%ADD10C,0.50*%\nD10*\nX2000000Y3000000D03*"),
      "In1_Cu.gbr": gerber(""),
      "In2_Cu.gbr": gerber(""),
      "B_Cu.gbr": gerber(""),
      "drill-L3-L4.drl": "M48\nMETRIC\nT1C0.20\n%\nT1\nX2.0Y3.0\nM30\n",
    }),
  ).toThrow(/No round pad.*0\.2mm via at \(2, 3\)/)
})
