import { expect, test } from "bun:test"
import { estimateJlcpcbQuote, type JlcpcbQuoteOptions } from "lib/index"
import {
  createBoardFeatures,
  createBomFromInvoice,
  createJlcPart,
  createPricedBomLine,
} from "./fixtures/create-test-order"

// NEMA23 Drive v0.4.1, 2026-12-22. Rebuild the CLI's merchandise estimate
// from the joint counts, loading fees and parts subtotal, without live lookups.
const quoteNema23 = (options: JlcpcbQuoteOptions = {}) =>
  estimateJlcpcbQuote({
    features: createBoardFeatures({
      widthMm: 56,
      heightMm: 56,
      smallestVia: { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
      smtJointsPerBoard: 220,
    }),
    bom: [
      ...createBomFromInvoice({
        extendedParts: 18,
        basicParts: 17,
        partsCostPerBoard: 126.21 / 50,
      }),
      createPricedBomLine({
        designators: ["J1"],
        part: createJlcPart({ lcsc: "C36", unitPrice: 0 }),
        footprintJoints: { smt: 0, throughHole: 4 },
      }),
    ],
    options: {
      quantity: 50,
      assembledQuantity: 50,
      carrier: "ups",
      ...options,
    },
  })

test("50 assembled NEMA23 boards match JLCPCB's packed weight and UPS freight", () => {
  const quote = quoteNema23()
  expect(quote.order.assembly).toBe("economic")
  expect(quote.total).toBe(269.26)
  expect(quote.shippingOptions.map((option) => option.weightKg)).toEqual([
    3.33, 3.33,
  ])
  expect(
    quote.summary.rows.find((row) => row.key === "shipping"),
  ).toMatchObject({
    total: 81.13,
    perBoard: 1.62,
  })
  // Retain the estimator's merchandise, duty, disbursement and sales tax.
  expect(quote.grandTotal).toBe(472.29)
  expect(quote.summary.grandTotal.perBoard).toBe(9.45)
})

test("supplying the checkout weight alone still estimates UPS freight", () => {
  const quote = quoteNema23({ shippingWeightKg: 3.33 })
  const ups = quote.shippingOptions.find((option) => option.carrier === "ups")
  expect(ups?.lineItems.find((item) => item.key === "shipping")).toMatchObject({
    cost: 81.13,
    confidence: "heuristic",
  })
})

test("only populated NEMA23 boards incur assembly weight", () => {
  const partial = quoteNema23({ assembledQuantity: 25 })
  expect(partial.shippingOptions[0]?.weightKg).toBe(2.232)
  const bare = quoteNema23({ assembly: "none" })
  expect(bare.shippingOptions[0]?.weightKg).toBe(0.671)
  const standard = quoteNema23({ assembly: "standard" })
  expect(standard.shippingOptions[0]?.weightKg).toBe(4.492)
})

test("UPS checkout calibration leaves bare rates and exact freight alone", () => {
  const bare = quoteNema23({ assembly: "none", shippingWeightKg: 3.33 })
  expect(bare.summary.rows.find((row) => row.key === "shipping")?.total).toBe(
    50.37,
  )
  const exact = quoteNema23({ shippingCost: 0 })
  expect(exact.summary.rows.find((row) => row.key === "shipping")?.total).toBe(
    0,
  )
  expect(exact.grandTotal).toBe(391.16)
  expect(exact.shippingOptions[0]?.lineItems[0]?.cost).toBe(58.87)
})

test.each([
  [0.968, 64.68],
  [1.01, 67.97],
  [3.5, 81.13],
  [3.51, 82.98],
  [7.62, 97.75],
])("assembled UPS freight at %s kg is $%s", (shippingWeightKg, cost) => {
  const quote = quoteNema23({ shippingWeightKg })
  expect(quote.summary.rows.find((row) => row.key === "shipping")?.total).toBe(
    cost,
  )
})
