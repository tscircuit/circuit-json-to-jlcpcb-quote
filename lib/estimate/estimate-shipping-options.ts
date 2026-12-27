import { landedCostPrices } from "../jlcpcb-price-table"
import type {
  AssemblyType,
  QuoteLineItem,
  ShippingCarrier,
  ShippingOption,
} from "../types"
import { createQuoteLineItem, roundToCents } from "./create-quote-line-item"
import { sumLineItems } from "./estimate-assembly-option"
import { estimateFreight } from "./estimate-freight"
import {
  estimateOrderWeightKg,
  type WeightInputs,
} from "./estimate-order-weight"
import { formatPercent } from "./format-percent"

const CARRIERS: ShippingCarrier[] = ["dhl", "ups"]

interface ShippedOrder extends WeightInputs {
  assembly: AssemblyType
  /** JLCPCB's "Merchandise Total" and its range */
  merchandise: { total: number; lowTotal: number; highTotal: number }
  selectedCarrier: ShippingCarrier
  /** Freight alone for `selectedCarrier`, before duties, fees and sales tax. */
  shippingCost?: number
  shippingWeightKg?: number
  salesTaxRate: number
}

const estimateShippingLineItem = (
  carrier: ShippingCarrier,
  order: ShippedOrder & { weightKg: number },
): QuoteLineItem => {
  const prices = landedCostPrices.carriers[carrier]
  if (carrier === order.selectedCarrier && order.shippingCost !== undefined) {
    const weightLabel =
      order.shippingWeightKg === undefined ? "" : ` ${order.shippingWeightKg}kg`
    return createQuoteLineItem({
      category: "shipping_and_taxes",
      key: "shipping",
      label: `Freight only, ${prices.service}${weightLabel}`,
      cost: order.shippingCost,
      confidence: "quoted",
    })
  }
  const assembly = order.assembledQuantity ? order.assembly : "none"
  const cost = estimateFreight(carrier, order.weightKg, assembly)
  const range = landedCostPrices.estimatedShippingRange
  return createQuoteLineItem({
    category: "shipping_and_taxes",
    key: "shipping",
    label: `Est. freight only, ${prices.service} ${order.weightKg}kg`,
    cost,
    lowCost: cost * range.lowFraction,
    highCost: cost * range.highFraction,
    confidence: "heuristic",
    note: "Duties, fees and taxes are listed separately. Confirm freight at checkout.",
  })
}

/** A charge that is a fixed fraction of the merchandise total */
const createMerchandiseTax = (tax: {
  key: string
  label: string
  rate: number
  merchandise: ShippedOrder["merchandise"]
}) =>
  createQuoteLineItem({
    category: "shipping_and_taxes",
    key: tax.key,
    label: `${tax.label} (${formatPercent(tax.rate)} of merchandise)`,
    cost: tax.merchandise.total * tax.rate,
    lowCost: tax.merchandise.lowTotal * tax.rate,
    highCost: tax.merchandise.highTotal * tax.rate,
    confidence: "calibrated",
  })

const estimateShippingOption = (
  carrier: ShippingCarrier,
  order: ShippedOrder & { weightKg: number },
): ShippingOption => {
  const prices = landedCostPrices.carriers[carrier]
  const lineItems = [
    estimateShippingLineItem(carrier, order),
    createMerchandiseTax({
      key: "import_taxes",
      label: "Import duties and taxes",
      rate: landedCostPrices.importTaxRate,
      merchandise: order.merchandise,
    }),
    createQuoteLineItem({
      category: "shipping_and_taxes",
      key: "disbursement_fee",
      label: "Duty and tax disbursement fee",
      cost: prices.disbursementFee,
      confidence: "quoted",
    }),
    createMerchandiseTax({
      key: "sales_tax",
      label: "Sales tax",
      rate: order.salesTaxRate,
      merchandise: order.merchandise,
    }),
  ]
  const total = sumLineItems(lineItems, "cost")
  const lowTotal = sumLineItems(lineItems, "lowCost")
  const highTotal = sumLineItems(lineItems, "highCost")
  return {
    carrier,
    service: prices.service,
    weightKg: order.weightKg,
    lineItems,
    total,
    lowTotal,
    highTotal,
    grandTotal: roundToCents(order.merchandise.total + total),
    lowGrandTotal: roundToCents(order.merchandise.lowTotal + lowTotal),
    highGrandTotal: roundToCents(order.merchandise.highTotal + highTotal),
  }
}

/**
 * What JLCPCB's checkout adds to the merchandise total for US delivery with
 * duties paid: shipping, import duties and taxes, the carrier's disbursement
 * fee, and state sales tax. One option per carrier.
 */
export const estimateShippingOptions = (
  order: ShippedOrder,
): ShippingOption[] => {
  for (const field of [
    "shippingCost",
    "shippingWeightKg",
    "salesTaxRate",
  ] as const) {
    const value = order[field]
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error(`${field} must be a finite, non-negative number`)
    }
  }
  const weightKg = order.shippingWeightKg ?? estimateOrderWeightKg(order)
  return CARRIERS.map((carrier) =>
    estimateShippingOption(carrier, { ...order, weightKg }),
  )
}
