import { expect, test } from "bun:test"
import {
  estimateOrderWeightKg,
  estimateShippingOptions,
} from "lib/estimate/estimate-shipping-options"
import {
  estimateJlcpcbQuote,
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

test("billable mass counts every PCB once and scales components with board area", () => {
  // Independent units: 100 cm2, 1.495mm substrate + 0.105mm full copper.
  // PCB mass = 37.0655g; components = 30g/board; carton = 350g.
  const features = createBoardFeatures({ widthMm: 100, heightMm: 100 })
  expect(
    estimateOrderWeightKg({ features, quantity: 10, assembledQuantity: 10 }),
  ).toBe(1.021)
  expect(
    estimateOrderWeightKg({ features, quantity: 10, assembledQuantity: 0 }),
  ).toBe(0.521)
  const small = {
    features: createBoardFeatures({ widthMm: 20, heightMm: 20 }),
    quantity: 100,
  }
  const large = { features, quantity: 100 }
  const assemblyDelta = (order: typeof small) =>
    estimateOrderWeightKg({ ...order, assembledQuantity: 100 }) -
    estimateOrderWeightKg({ ...order, assembledQuantity: 50 })
  expect(assemblyDelta(large)).toBeGreaterThan(assemblyDelta(small) * 20)
})

test("dimensional weight can exceed the gross mass for thin populated boards", () => {
  const features = createBoardFeatures({
    widthMm: 100,
    heightMm: 100,
    material: "flex",
    thicknessMm: 0.11,
    numLayers: 2,
  })
  // 100cm2 * (0.11 + 20)mm * 100 * 1.5 / 50000 + 0.35kg carton.
  expect(
    estimateOrderWeightKg({ features, quantity: 100, assembledQuantity: 100 }),
  ).toBe(6.383)
})

const shippingOrder = () => ({
  features: createBoardFeatures({ widthMm: 40, heightMm: 40 }),
  quantity: 200,
  assembledQuantity: 200,
  merchandise: { total: 600, lowTotal: 550, highTotal: 650 },
  selectedCarrier: "ups" as const,
  salesTaxRate: 0.08625,
})

test("a combined checkout tax/fee amount replaces every estimate for only its carrier", () => {
  const options = estimateShippingOptions({
    ...shippingOrder(),
    shippingCost: 150,
    taxesAndFeesCost: 210,
    shippingWeightKg: 3,
  })
  const ups = options.find((o) => o.carrier === "ups")!
  expect(ups.lineItems.map((i) => [i.key, i.cost, i.confidence])).toEqual([
    ["shipping", 150, "quoted"],
    ["taxes_and_fees", 210, "quoted"],
  ])
  expect(ups.weightKg).toBe(3)
  expect(ups.grandTotal).toBe(960)
  expect(ups.lowGrandTotal).toBe(910)
  expect(ups.highGrandTotal).toBe(1010)
  const dhl = options.find((o) => o.carrier === "dhl")!
  expect(dhl.lineItems.map((i) => i.key)).toEqual([
    "shipping",
    "import_taxes",
    "disbursement_fee",
    "sales_tax",
  ])
  expect(dhl.lineItems[0]?.confidence).toBe("heuristic")
})

test("zero checkout charges are respected, and no fee is added back", () => {
  const ups = estimateShippingOptions({
    ...shippingOrder(),
    shippingCost: 0,
    taxesAndFeesCost: 0,
  }).find((o) => o.carrier === "ups")!
  expect(ups.total).toBe(0)
  expect(ups.grandTotal).toBe(600)
})

test("rate overrides change separate tax estimates without changing freight", () => {
  const ups = estimateShippingOptions({
    ...shippingOrder(),
    shippingCost: 150,
    importTaxRate: 0.2,
    salesTaxRate: 0.05,
    isDefaultSalesTaxRate: false,
  }).find((o) => o.carrier === "ups")!
  expect(ups.lineItems.map((i) => [i.key, i.cost])).toEqual([
    ["shipping", 150],
    ["import_taxes", 120],
    ["disbursement_fee", 4.44],
    ["sales_tax", 30],
  ])
})

test("unconfirmed bulk freight and tax lines expose uncertainty", () => {
  const ups = estimateShippingOptions({
    ...shippingOrder(),
    shippingWeightKg: 10,
  }).find((o) => o.carrier === "ups")!
  expect(ups.lineItems.every((i) => i.confidence === "heuristic")).toBe(true)
  expect(ups.lineItems[0]?.note).toContain("bulk carrier tiers are unknown")
  for (const item of ups.lineItems) {
    expect(item.lowCost).toBeLessThan(item.cost)
    expect(item.highCost).toBeGreaterThan(item.cost)
  }
})

test("invalid monetary, weight and rate overrides are refused", () => {
  for (const key of [
    "shippingCost",
    "shippingWeightKg",
    "taxesAndFeesCost",
    "importTaxRate",
    "salesTaxRate",
  ]) {
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        estimateShippingOptions({ ...shippingOrder(), [key]: value }),
      ).toThrow(`${key} must be a finite number of at least 0`)
    }
  }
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
      "note": "Shipping and taxes assume delivery to the United States with duties paid. Freight excludes the separately listed checkout duties, taxes and fees. Taxes are estimates: 35% import charges (historical assumption, not a universal tariff) and 8.625% sales tax (historical address; set the rate for your delivery address). Other destinations are not modelled.",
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
    `"Shipping and taxes assume delivery to the United States with duties paid. Freight excludes the separately listed checkout duties, taxes and fees. Taxes are estimates: 35% import charges (historical assumption, not a universal tariff) and 7.25% sales tax (supplied address rate). Other destinations are not modelled."`,
  )
})

test("public 100-board small-board example does not inherit 87g per assembly", () => {
  // Public reproduction: https://github.com/tscircuit/docs/blob/2738ad9/static/img/tsci-quote-estimate-nema17-100.png
  const total = 329.59
  const dhl = estimateShippingOptions({
    features: createBoardFeatures({ widthMm: 42.3, heightMm: 42.32 }),
    quantity: 100,
    assembledQuantity: 100,
    merchandise: { total, lowTotal: total, highTotal: total },
    selectedCarrier: "dhl",
    salesTaxRate: 0.08625,
  })[0]!
  // Regression bound, not a claim of measured shipping mass or a carrier quote.
  expect(dhl.weightKg).toBeLessThan(3)
  expect(dhl.lineItems[0]?.cost).toBeLessThan(120)
  expect(dhl.lineItems[0]?.confidence).toBe("heuristic")
  expect(dhl.lineItems[0]?.note).toContain("bulk carrier tiers are unknown")
})
