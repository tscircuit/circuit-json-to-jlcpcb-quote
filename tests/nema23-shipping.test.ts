import { expect, test } from "bun:test"
import {
  estimateJlcpcbQuote,
  estimateOrderWeightKg,
  type JlcpcbQuoteOptions,
} from "lib/index"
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

// Keep this checkout out of the price table and packing calibration.
const checkout = { weightKg: 3.33, ups: 81.13 }

const freight = (shippingWeightKg: number) => {
  const quote = quoteNema23({ shippingWeightKg })
  const row = quote.summary.rows.find((row) => row.key === "shipping")
  if (!row) throw new Error("Missing shipping row")
  return row.total
}

test("50 assembled NEMA23 boards estimate weight and UPS freight within 10% of checkout", () => {
  const quote = quoteNema23()
  expect(quote.order.assembly).toBe("economic")
  expect(quote.total).toBe(269.26)
  for (const option of quote.shippingOptions) {
    expect(Math.abs(option.weightKg / checkout.weightKg - 1)).toBeLessThan(0.1)
  }
  const shipping = quote.summary.rows.find((row) => row.key === "shipping")
  if (!shipping) throw new Error("Missing shipping row")
  expect(Math.abs(shipping.total / checkout.ups - 1)).toBeLessThan(0.1)
  expect(shipping.perBoard).toBeCloseTo(shipping.total / 50, 2)
  // Retain the estimator's merchandise, duty, disbursement and sales tax.
  expect(quote.grandTotal).toBeCloseTo(
    269.26 + 94.24 + 4.44 + 23.22 + shipping.total,
    2,
  )
  expect(quote.summary.grandTotal.perBoard).toBeCloseTo(
    quote.grandTotal / 50,
    2,
  )
})

test("the reference size follows the same packing and freight rules as nearby sizes", () => {
  const quote = quoteNema23()
  const weightAt = (widthMm: number) =>
    estimateOrderWeightKg({
      ...quote.order,
      features: { ...quote.features, widthMm },
    })
  const smaller = weightAt(55)
  const reference = weightAt(56)
  const larger = weightAt(57)
  expect(quote.shippingOptions[0]?.weightKg).toBe(reference)
  expect(smaller).toBeLessThan(reference)
  expect(larger).toBeGreaterThan(reference)
  // At constant height both the area and perimeter change linearly.
  expect(reference).toBeCloseTo((smaller + larger) / 2, 3)

  // Neighboring billing brackets have equal spacing in the interpolated range.
  expect(freight(checkout.weightKg)).toBeCloseTo(
    (freight(checkout.weightKg - 0.5) + freight(checkout.weightKg + 0.5)) / 2,
    1,
  )
})

test("supplying the checkout weight alone still estimates UPS freight", () => {
  const quote = quoteNema23({ shippingWeightKg: checkout.weightKg })
  const ups = quote.shippingOptions.find((option) => option.carrier === "ups")
  const freight = ups?.lineItems.find((item) => item.key === "shipping")
  expect(freight?.confidence).toBe("heuristic")
  expect(freight?.lowCost).toBeLessThan(checkout.ups)
  expect(freight?.highCost).toBeGreaterThan(checkout.ups)
  const exact = quoteNema23({ shippingCost: checkout.ups })
  expect(exact.summary.rows.find((row) => row.key === "shipping")?.total).toBe(
    checkout.ups,
  )
})

test("only populated NEMA23 boards incur assembly weight", () => {
  const partial = quoteNema23({ assembledQuantity: 25 })
  const full = quoteNema23()
  const bare = quoteNema23({ assembly: "none" })
  expect(bare.shippingOptions[0]?.weightKg).toBe(0.671)
  expect(partial.shippingOptions[0]!.weightKg).toBeGreaterThan(
    bare.shippingOptions[0]!.weightKg,
  )
  expect(partial.shippingOptions[0]!.weightKg).toBeLessThan(
    full.shippingOptions[0]!.weightKg,
  )
  const standard = quoteNema23({ assembly: "standard" })
  expect(standard.shippingOptions[0]?.weightKg).toBe(4.492)
})

test("UPS checkout calibration leaves bare rates and exact freight alone", () => {
  const bare = quoteNema23({
    assembly: "none",
    shippingWeightKg: checkout.weightKg,
  })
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

test("UPS rounds up in half-kilo steps between checkout and calculator rates", () => {
  expect(freight(0.45)).toBe(26.19)
  expect(freight(0.968)).toBe(64.68)
  expect(freight(7.62)).toBe(97.75)
  for (let kg = 1; kg < 8; kg += 0.5) {
    expect(freight(kg + 0.001)).toBeGreaterThan(freight(kg))
    expect(freight(kg + 0.001)).toBe(freight(kg + 0.5))
  }
})
