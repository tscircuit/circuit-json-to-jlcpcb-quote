import { expect, test } from "bun:test"
import { estimateShippingOptions } from "lib/estimate/estimate-shipping-options"
import {
  estimateJlcpcbQuote,
  estimateOrderWeightGrams,
  estimateOrderWeightKg,
  formatJlcpcbQuote,
  type ShippingCarrier,
} from "lib/index"
import { createBoardFeatures } from "./fixtures/create-test-order"

/**
 * Replays the checkout of tscircuit's orders: given the merchandise total
 * and the shipping cost JLCPCB showed, the taxes and fees must add up to the
 * grand total JLCPCB charged.
 */
const replayCheckout = (checkout: {
  merchandiseTotal: number
  carrier: ShippingCarrier
  shippingCost: number
}) => {
  const merchandise = {
    total: checkout.merchandiseTotal,
    lowTotal: checkout.merchandiseTotal,
    highTotal: checkout.merchandiseTotal,
  }
  const shippingOption = estimateShippingOptions({
    features: createBoardFeatures({ widthMm: 144.5, heightMm: 82 }),
    quantity: 5,
    assembledQuantity: 2,
    assembly: "economic",
    merchandise,
    selectedCarrier: checkout.carrier,
    shippingCost: checkout.shippingCost,
    salesTaxRate: 0.08625,
  }).find((option) => option.carrier === checkout.carrier)
  return {
    lineItems: Object.fromEntries(
      shippingOption?.lineItems.map((item) => [item.key, item.cost]) ?? [],
    ),
    grandTotal: shippingOption?.grandTotal,
  }
}

test("Y98 checkout with DHL: $421.65", () => {
  expect(
    replayCheckout({
      merchandiseTotal: 260.77,
      carrier: "dhl",
      shippingCost: 39.58,
    }),
  ).toEqual({
    lineItems: {
      shipping: 39.58,
      import_taxes: 91.27, // invoice: 91.28
      disbursement_fee: 7.52,
      sales_tax: 22.49, // invoice: 22.50
    },
    grandTotal: 421.63, // invoice: 421.65
  })
})

test("Y98 checkout with UPS: $443.67", () => {
  const { grandTotal } = replayCheckout({
    merchandiseTotal: 260.77,
    carrier: "ups",
    shippingCost: 64.68,
  })
  expect(grandTotal).toBeCloseTo(443.67 - 0.02, 2)
})

test("Y63 checkout with DHL: $223.19", () => {
  const { grandTotal } = replayCheckout({
    merchandiseTotal: 125.3,
    carrier: "dhl",
    shippingCost: 35.7,
  })
  expect(Math.abs((grandTotal ?? 0) - 223.19)).toBeLessThanOrEqual(0.02)
})

test("order weight matches JLCPCB's quote page for the fitted board", () => {
  const order = {
    features: createBoardFeatures({ widthMm: 144.5, heightMm: 82 }),
    quantity: 5,
  }
  expect(estimateOrderWeightKg({ ...order, assembledQuantity: 0 })).toBe(0.33)
  expect(estimateOrderWeightKg({ ...order, assembledQuantity: 2 })).toBe(0.968)
  expect(estimateOrderWeightKg({ ...order, assembledQuantity: 5 })).toBe(1.23)
})

test("small-order packing excludes the measured weight of installed parts", () => {
  // tscircuit/fake-web-jlcpcb@75bcded, initial/final-calculation-costs.
  const order = {
    features: createBoardFeatures({ widthMm: 12, heightMm: 30, numLayers: 2 }),
    quantity: 5,
  }
  const bare = estimateOrderWeightGrams({ ...order, assembledQuantity: 0 })
  const packed = estimateOrderWeightGrams({ ...order, assembledQuantity: 2 })
  expect(packed.packagingGrams - bare.packagingGrams).toBeCloseTo(
    172.7351 - 126 - 4.3551,
    4,
  )
})

test("weight scales with dimensions, thickness and quantities across service changes", () => {
  const weight = (
    widthMm: number,
    heightMm: number,
    quantity: number,
    assembledQuantity: number,
    thicknessMm = 1.6,
  ) =>
    estimateOrderWeightKg({
      features: createBoardFeatures({ widthMm, heightMm, thicknessMm }),
      quantity,
      assembledQuantity,
    })
  for (const [width, height] of [
    [25, 40],
    [48, 72],
    [150, 150],
    [35, 200],
  ] as const) {
    expect(weight(width, height, 20, 10)).toBe(weight(height, width, 20, 10))
    expect(weight(width + 5, height, 20, 10)).toBeGreaterThan(
      weight(width, height, 20, 10),
    )
    expect(weight(width, height, 20, 10)).toBeGreaterThan(
      weight(width, height, 20, 10, 0.8),
    )
    for (let count = 1; count <= 60; count++) {
      expect(weight(width, height, count + 1, count + 1)).toBeGreaterThan(
        weight(width, height, count, count),
      )
      expect(weight(width, height, 60, count)).toBeGreaterThanOrEqual(
        weight(width, height, 60, count - 1),
      )
    }
  }
})

// US calculator observations, 2026-12-20. Test both sides of the rate
// changes, including the switch to bulk rates above 20 kg.
test.each([
  { kg: 0.33, dhl: 30.39, ups: 26.19 },
  { kg: 0.75, dhl: 31.77, ups: 31.2 },
  { kg: 5, dhl: 78.73, ups: 66.59 },
  { kg: 5.09, dhl: 141.17, ups: 70.93 },
  { kg: 7.62, dhl: 195.31, ups: 97.75 },
  { kg: 19.86, dhl: 444.18, ups: 186.05 },
  { kg: 20.01, dhl: 255.19, ups: 188.12 },
  { kg: 31.06, dhl: 388.85, ups: 286.67 },
])("US freight for $kg kg", ({ kg, dhl, ups }) => {
  const quote = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [],
    options: { assembly: "none", shippingWeightKg: kg },
  })
  expect(
    quote.shippingOptions.map(({ carrier, weightKg, lineItems }) => [
      carrier,
      weightKg,
      lineItems.find((item) => item.key === "shipping")?.cost,
    ]),
  ).toEqual([
    ["dhl", kg, dhl],
    ["ups", kg, ups],
  ])
})

test.each(["shippingCost", "shippingWeightKg", "salesTaxRate"] as const)(
  "rejects negative and non-finite %s before returning a quote",
  (field) => {
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        estimateJlcpcbQuote({
          features: createBoardFeatures(),
          bom: [],
          options: { [field]: value },
        }),
      ).toThrow(field)
    }
  },
)

test("zero freight and tax overrides are not replaced by estimates", () => {
  const quote = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [],
    options: { carrier: "dhl", shippingCost: 0, salesTaxRate: 0 },
  })
  const dhl = quote.shippingOptions.find((option) => option.carrier === "dhl")
  expect(dhl?.lineItems.find((item) => item.key === "shipping")?.cost).toBe(0)
  expect(dhl?.lineItems.find((item) => item.key === "sales_tax")?.cost).toBe(0)
})

test("an exact UPS freight override still estimates DHL at the supplied weight", () => {
  const quote = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [],
    options: { carrier: "ups", shippingWeightKg: 11.14, shippingCost: 65 },
  })
  const [dhl, ups] = quote.shippingOptions
  if (!dhl || !ups) throw new Error("Expected both shipping options")
  // The calculator returned $269.45 for this intermediate 11.5 kg bracket.
  expect(dhl.lineItems.find((item) => item.key === "shipping")?.cost).toBe(
    269.45,
  )
  expect(ups.lineItems.find((item) => item.key === "shipping")).toMatchObject({
    cost: 65,
    lowCost: 65,
    highCost: 65,
    confidence: "quoted",
  })
  expect(quote.grandTotal).toBe(ups.grandTotal)
})

test("the quote states which destination its taxes are for", () => {
  const quote = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [],
    options: { assembly: "none" },
  })
  expect(quote.destination).toMatchInlineSnapshot(`
    {
      "country": "US",
      "importTaxRate": 0.35,
      "isDefaultSalesTaxRate": true,
      "note": "Shipping and taxes assume delivery to the United States with duties paid: 35% import duties and 8.625% sales tax (the rate on tscircuit's orders; it depends on the delivery address). Other destinations are not modelled.",
      "salesTaxRate": 0.08625,
    }
  `)
  expect(formatJlcpcbQuote(quote)).toContain(quote.destination.note)

  const otherAddress = estimateJlcpcbQuote({
    features: createBoardFeatures(),
    bom: [],
    options: { assembly: "none", salesTaxRate: 0.0725 },
  })
  expect(otherAddress.destination.note).toMatchInlineSnapshot(
    `"Shipping and taxes assume delivery to the United States with duties paid: 35% import duties and 7.25% sales tax. Other destinations are not modelled."`,
  )
})

test.each([
  { kg: 0.4, dhl: 35.7, ups: 26.19 },
  { kg: 0.968, dhl: 39.58, ups: 64.68 },
  { kg: 2.43, dhl: 55.91, ups: 77.23 },
  { kg: 2.501, dhl: 59.96, ups: 78.45 },
  { kg: 7.62, dhl: 195.31, ups: 131.23 },
  { kg: 14.9, dhl: 341.4, ups: 186.78 },
])("Economic PCBA US freight at $kg kg", ({ kg, dhl, ups }) => {
  const options = estimateShippingOptions({
    features: createBoardFeatures(),
    quantity: 5,
    assembledQuantity: 2,
    assembly: "economic",
    merchandise: { total: 100, lowTotal: 100, highTotal: 100 },
    selectedCarrier: "ups",
    shippingWeightKg: kg,
    salesTaxRate: 0,
  })
  expect(
    options.map(
      (option) =>
        option.lineItems.find((item) => item.key === "shipping")?.cost,
    ),
  ).toEqual([dhl, ups])
})
