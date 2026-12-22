import { landedCostPrices } from "../jlcpcb-price-table"
import type {
  AssemblyType,
  BoardFeatures,
  QuoteLineItem,
  ShippingCarrier,
  ShippingOption,
} from "../types"
import { createQuoteLineItem, roundToCents } from "./create-quote-line-item"
import { sumLineItems } from "./estimate-assembly-option"
import { formatPercent } from "./format-percent"
import { getEconomicUnavailableReasons } from "./select-assembly-type"

const CARRIERS: ShippingCarrier[] = ["dhl", "ups"]

interface WeightInputs {
  features: BoardFeatures
  quantity: number
  assembledQuantity: number
  /** Use the resolved service when available, including BOM restrictions. */
  assembly?: AssemblyType
}

interface ShippedOrder extends WeightInputs {
  /** JLCPCB's "Merchandise Total" and its range */
  merchandise: { total: number; lowTotal: number; highTotal: number }
  selectedCarrier: ShippingCarrier
  /** Freight alone for `selectedCarrier`, before duties, fees and sales tax. */
  shippingCost?: number
  shippingWeightKg?: number
  salesTaxRate: number
}

/** Estimated billable weight, including packaging, before carrier rounding. */
export const estimateOrderWeightKg = (order: WeightInputs): number => {
  const { weight } = landedCostPrices
  const boardAreaCm2 = (order.features.widthMm * order.features.heightMm) / 100
  const pcbGrams =
    weight.bareGramsPerCm2PerMm *
    boardAreaCm2 *
    order.features.thicknessMm *
    order.quantity
  let grams = weight.packagingGrams + pcbGrams
  if (order.assembledQuantity > 0 && order.assembly !== "none") {
    const service =
      order.assembly ??
      (getEconomicUnavailableReasons({ ...order, bom: [] }).length > 0
        ? "standard"
        : "economic")
    const packing = service === "economic" ? weight.economic : weight
    const gramsPerAssembly =
      packing.gramsPerAssembledBoard +
      packing.assemblyGramsPerCm2 * boardAreaCm2
    grams +=
      weight.assemblyPackagingGrams + gramsPerAssembly * order.assembledQuantity
  }
  return Math.round(grams) / 1000
}

const { freightBrackets, assembledUpsFreightBrackets } = landedCostPrices
const lastCheckout = assembledUpsFreightBrackets.at(-1)!
const assembledUpsRates = [
  ...assembledUpsFreightBrackets,
  ...freightBrackets.filter(
    ({ kg, ups }) => kg > lastCheckout.kg && ups > lastCheckout.ups,
  ),
] as const

type Bracket<C extends ShippingCarrier> = { kg: number } & Record<C, number>

const interpolateFreight = <C extends ShippingCarrier>(
  carrier: C,
  billedKg: number,
  brackets: readonly [Bracket<C>, ...Bracket<C>[]],
) => {
  let lower = brackets[0]
  for (const upper of brackets) {
    if (billedKg <= upper.kg) {
      if (billedKg <= lower.kg) return lower[carrier]
      const fraction = (billedKg - lower.kg) / (upper.kg - lower.kg)
      return lower[carrier] + fraction * (upper[carrier] - lower[carrier])
    }
    lower = upper
  }
  return billedKg * landedCostPrices.carriers[carrier].bulkFreightPerKg
}

/** Round up first, then interpolate only the unsampled billing brackets. */
const estimateFreight = (
  carrier: ShippingCarrier,
  order: ShippedOrder & { weightKg: number },
) => {
  const { weightKg, assembledQuantity } = order
  const billedKg =
    weightKg > 20 ? Math.ceil(weightKg) : Math.ceil(weightKg * 2) / 2
  if (carrier === "ups" && assembledQuantity > 0 && order.assembly !== "none") {
    return interpolateFreight(carrier, billedKg, assembledUpsRates)
  }
  return interpolateFreight(carrier, billedKg, freightBrackets)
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
  const cost = estimateFreight(carrier, order)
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
  const weightKg = order.shippingWeightKg ?? estimateOrderWeightKg(order)
  return CARRIERS.map((carrier) =>
    estimateShippingOption(carrier, { ...order, weightKg }),
  )
}
