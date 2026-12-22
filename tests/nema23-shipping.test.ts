import { expect, test } from "bun:test"
import {
  estimateJlcpcbQuote,
  estimateOrderWeightKg,
  type JlcpcbQuoteOptions,
} from "lib/index"
import { nema23Bom, nema23Features } from "./fixtures/nema23"

// Keep the order under test out of the packing and freight calibration.
const checkout = { weightKg: 3.33, ups: 81.13 }

const quoteNema23 = (options: JlcpcbQuoteOptions = {}) =>
  estimateJlcpcbQuote({
    features: nema23Features,
    bom: nema23Bom,
    options: {
      quantity: 50,
      assembledQuantity: 50,
      carrier: "ups",
      ...options,
    },
  })

const freight = (options: JlcpcbQuoteOptions) => {
  const row = quoteNema23(options).summary.rows.find(
    (row) => row.key === "shipping",
  )
  if (!row) throw new Error("Missing shipping row")
  return row.total
}

test("50 assembled NEMA23 boards estimate weight and UPS freight within 10% of checkout", () => {
  const quote = quoteNema23()
  expect(quote.order.assembly).toBe("economic")
  expect(quote.total).toBe(269.15)
  for (const option of quote.shippingOptions) {
    expect(Math.abs(option.weightKg / checkout.weightKg - 1)).toBeLessThan(0.1)
  }
  const shipping = quote.summary.rows.find((row) => row.key === "shipping")
  if (!shipping) throw new Error("Missing shipping row")
  expect(Math.abs(shipping.total / checkout.ups - 1)).toBeLessThan(0.1)
  expect(shipping.perBoard).toBeCloseTo(shipping.total / 50, 2)
  expect(quote.grandTotal).toBeCloseTo(
    269.15 + 94.2 + 4.44 + 23.21 + shipping.total,
    2,
  )
})

test("the reference size follows the same packing rules as nearby sizes", () => {
  const quote = quoteNema23()
  const weightAt = (widthMm: number) =>
    estimateOrderWeightKg({
      ...quote.order,
      bom: quote.bom,
      features: { ...quote.features, widthMm },
    })
  const reference = weightAt(56)
  expect(quote.shippingOptions[0]?.weightKg).toBe(reference)
  expect(weightAt(55)).toBeLessThan(reference)
  expect(weightAt(57)).toBeGreaterThan(reference)
  // Each result has already been rounded to the nearest gram.
  const midpoint = (weightAt(55) + weightAt(57)) / 2
  expect(Math.abs(reference - midpoint)).toBeLessThanOrEqual(0.001)
})

test("weight overrides use the carrier bracket and freight overrides win", () => {
  const shippingWeightKg = checkout.weightKg
  expect(freight({ shippingWeightKg })).toBeCloseTo(
    (freight({ shippingWeightKg: shippingWeightKg - 0.5 }) +
      freight({ shippingWeightKg: shippingWeightKg + 0.5 })) /
      2,
    2,
  )
  expect(freight({ shippingWeightKg, assembly: "none" })).toBe(50.37)
  expect(freight({ shippingCost: checkout.ups })).toBe(checkout.ups)
  expect(freight({ shippingCost: 0 })).toBe(0)
})

test("crossing the Economic limit adds one board's weight", () => {
  const at = (quantity: number) =>
    quoteNema23({ quantity, assembledQuantity: quantity })
  const before = at(49)
  const last = at(50)
  const next = at(51)
  expect(last.order.assembly).toBe("economic")
  expect(next.order.assembly).toBe("standard")
  const weight = (quote: ReturnType<typeof at>) =>
    quote.shippingOptions[0]!.weightKg
  const increment = weight(next) - weight(last)
  expect(increment).toBeGreaterThan(0)
  expect(increment).toBeCloseTo(weight(last) - weight(before), 2)
})
