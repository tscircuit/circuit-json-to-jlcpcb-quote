import { expect, test } from "bun:test"
import { type BoardFeatures, estimateJlcpcbQuote } from "lib/index"

const createFlexFeatures = (
  overrides: Partial<BoardFeatures> = {},
): BoardFeatures => ({
  widthMm: 50,
  heightMm: 40,
  numLayers: 2,
  thicknessMm: 0.11,
  material: "flex",
  stiffenerCount: 0,
  viaCount: 2,
  smallestVia: null,
  viaSizes: [],
  holeCount: 2,
  minTraceWidthMm: 0.15,
  sidesWithComponents: [],
  smtJointsPerBoard: 0,
  ...overrides,
})

test("a smaller wide-pad via does not hide the flex Kelvin test warning", () => {
  const exemptQuote = estimateJlcpcbQuote({
    features: createFlexFeatures({
      smallestVia: { holeDiameterMm: 0.2, padDiameterMm: 0.45 },
      viaSizes: [{ holeDiameterMm: 0.2, padDiameterMm: 0.45 }],
    }),
    bom: [],
    options: { assembly: "none" },
  })
  expect(exemptQuote.warnings).toEqual([])

  const mixedQuote = estimateJlcpcbQuote({
    features: createFlexFeatures({
      smallestVia: { holeDiameterMm: 0.2, padDiameterMm: 0.45 },
      viaSizes: [
        { holeDiameterMm: 0.2, padDiameterMm: 0.45 },
        { holeDiameterMm: 0.25, padDiameterMm: 0.4 },
      ],
    }),
    bom: [],
    options: { assembly: "none" },
  })
  expect(mixedQuote.warnings).toEqual([
    "A via (0.25/0.4mm) would require a 4-wire Kelvin test on a rigid board. Kelvin testing for flex boards is unpriced.",
  ])
})

test("flex via fee and minimum-hole warning inspect viaSizes when smallestVia is not the minimum", () => {
  const quote = estimateJlcpcbQuote({
    features: createFlexFeatures({
      numLayers: 4,
      smallestVia: null,
      viaSizes: [
        { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
        { holeDiameterMm: 0.14, padDiameterMm: 0.35 },
      ],
    }),
    bom: [],
    options: { assembly: "none" },
  })
  expect(quote.additionalFees.map((fee) => [fee.key, fee.cost])).toEqual([
    ["very_small_via", 16.29],
  ])
  expect(quote.warnings).toEqual([
    "A via (0.14/0.35mm) would require a 4-wire Kelvin test on a rigid board. Kelvin testing for flex boards is unpriced.",
    "Via hole 0.14mm is below JLCPCB's 0.15mm minimum",
  ])
})
