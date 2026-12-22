import { expect, test } from "bun:test"
import { estimateShippingOptions } from "lib/estimate/estimate-shipping-options"
import { estimateOrderWeightKg } from "lib/index"
import { createBoardFeatures } from "./fixtures/create-test-order"

// December 2026 order details. Use the revised dimensions and the order's
// total weight (the PCB and assembly lines were rounded separately).
// These orders did not report individual part masses, so replay without a BOM.
const history = [
  {
    widthMm: 42.3,
    heightMm: 42.32,
    quantity: 5,
    assembly: "economic",
    kg: 0.38,
  },
  {
    widthMm: 42.3,
    heightMm: 42.32,
    quantity: 50,
    assembly: "economic",
    kg: 2.43,
    us: { carrier: "dhl", freight: 55.91 },
  },
  {
    widthMm: 70,
    heightMm: 70,
    quantity: 50,
    assembly: "standard",
    kg: 4.4,
    us: { carrier: "ups", freight: 100.09 },
  },
  {
    widthMm: 139,
    heightMm: 130,
    quantity: 5,
    assembly: "standard",
    kg: 1.67,
    us: { carrier: "ups", freight: 80.15 },
  },
] as const

test.each(history)(
  "order history: $quantity × $widthMm mm, $assembly",
  (record) => {
    const { widthMm, heightMm, quantity, assembly, kg } = record
    const order = {
      features: createBoardFeatures({ widthMm, heightMm }),
      quantity,
      assembledQuantity: quantity,
      assembly,
    }
    expect(Math.abs(estimateOrderWeightKg(order) / kg - 1)).toBeLessThan(0.05)

    // Only the three US DDP orders are comparable to the carrier tables.
    if (!("us" in record)) return
    const { carrier, freight } = record.us
    for (const shippingWeightKg of [kg, undefined]) {
      const options = estimateShippingOptions({
        ...order,
        selectedCarrier: carrier,
        shippingWeightKg,
        merchandise: { total: 100, lowTotal: 100, highTotal: 100 },
        salesTaxRate: 0,
      })
      const cost = options
        .find((option) => option.carrier === carrier)
        ?.lineItems.find((item) => item.key === "shipping")?.cost
      if (cost === undefined) throw new Error("Missing freight")
      expect(Math.abs(cost - freight)).toBeLessThan(1)
    }
  },
)
