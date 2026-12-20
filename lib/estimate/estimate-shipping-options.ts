import { landedCostPrices } from "../jlcpcb-price-table"
import type {
  BoardFeatures,
  QuoteLineItem,
  ShippingCarrier,
  ShippingOption,
} from "../types"
import { createQuoteLineItem, roundToCents } from "./create-quote-line-item"
import { sumLineItems } from "./estimate-assembly-option"
import { formatPercent } from "./format-percent"

const CARRIERS: ShippingCarrier[] = ["dhl", "ups"]

interface ShippedOrder {
  features: BoardFeatures
  quantity: number
  assembledQuantity: number
  /** JLCPCB's "Merchandise Total" and its range */
  merchandise: { total: number; lowTotal: number; highTotal: number }
  selectedCarrier: ShippingCarrier
  /** Exact shipping cost for `selectedCarrier`, from JLCPCB's checkout */
  shippingCost?: number
  taxesAndFeesCost?: number
  importTaxRate?: number
  isDefaultSalesTaxRate?: boolean
  shippingWeightKg?: number
  salesTaxRate: number
}

/**
 * Heuristic billable weight: max(material + components, packed volume) + carton.
 * A packing estimate, NOT JLCPCB's measured weight. Exact checkout weight wins.
 */
export const estimateOrderWeightKg = (order: {
  features: BoardFeatures
  quantity: number
  assembledQuantity: number
}): number => {
  const { weight } = landedCostPrices
  const { features, quantity, assembledQuantity } = order
  const areaCm2 = (features.widthMm * features.heightMm) / 100
  const copperMm =
    Math.min(features.numLayers, 2) * weight.outerCopperMm +
    Math.max(0, features.numLayers - 2) * weight.innerCopperMm
  const substrateMm = Math.max(0, features.thicknessMm - copperMm)
  const density =
    features.material === "fr4" ? weight.fr4GramsPerCm3 : weight.flexGramsPerCm3
  const pcbGrams =
    (areaCm2 * (substrateMm * density + copperMm * weight.copperGramsPerCm3)) /
    10
  // Every PCB is counted once, including the ones that get assembled.
  const grossKg =
    (pcbGrams * quantity +
      areaCm2 * weight.componentGramsPerCm2 * assembledQuantity) /
    1000
  const packedHeightCm =
    (features.thicknessMm * quantity +
      weight.assembledPackingHeightMm * assembledQuantity) /
    10
  const dimensionalKg =
    (areaCm2 * packedHeightCm * weight.packingAreaFactor) /
    weight.volumetricDivisorCm3PerKg
  const cartonKg =
    assembledQuantity > 0 ? weight.assemblyPackagingKg : weight.barePackagingKg
  return Math.ceil((Math.max(grossKg, dimensionalKg) + cartonKg) * 1000) / 1000
}

const estimateShippingLineItem = (
  carrier: ShippingCarrier,
  order: ShippedOrder & { weightKg: number },
): QuoteLineItem => {
  const prices = landedCostPrices.carriers[carrier]
  const label = `Shipping, ${prices.service} (${order.weightKg}kg)`
  if (carrier === order.selectedCarrier && order.shippingCost !== undefined) {
    return createQuoteLineItem({
      category: "shipping_and_taxes",
      key: "shipping",
      label,
      cost: order.shippingCost,
      confidence: "quoted",
    })
  }
  const cost = prices.shippingBase + prices.shippingPerKg * order.weightKg
  const calibration = landedCostPrices.shippingCalibrationKg
  const extrapolated =
    order.weightKg < calibration.low || order.weightKg > calibration.high
  const range =
    order.shippingWeightKg === undefined || extrapolated
      ? landedCostPrices.extrapolatedShippingRange
      : landedCostPrices.estimatedShippingRange
  return createQuoteLineItem({
    category: "shipping_and_taxes",
    key: "shipping",
    label,
    cost,
    lowCost: cost * range.lowFraction,
    highCost: cost * range.highFraction,
    confidence: "heuristic",
    note: `Freight only; duties, taxes and fees are separate checkout lines. ${extrapolated ? "Outside the observed 0.33–0.968kg range; bulk carrier tiers are unknown. " : ""}${order.shippingWeightKg === undefined ? "Weight uses heuristic component and packing allowances. " : ""}Verify freight and billable weight at checkout.`,
  })
}

/** A charge that is a fixed fraction of the merchandise total */
const createMerchandiseTax = (tax: {
  key: string
  label: string
  rate: number
  merchandise: ShippedOrder["merchandise"]
  uncertainRate: boolean
}) =>
  createQuoteLineItem({
    category: "shipping_and_taxes",
    key: tax.key,
    label: `${tax.label} (${formatPercent(tax.rate)} of merchandise)`,
    cost: tax.merchandise.total * tax.rate,
    lowCost:
      tax.merchandise.lowTotal *
      tax.rate *
      (tax.uncertainRate ? landedCostPrices.estimatedTaxRange.lowFraction : 1),
    highCost:
      tax.merchandise.highTotal *
      tax.rate *
      (tax.uncertainRate ? landedCostPrices.estimatedTaxRange.highFraction : 1),
    confidence: "heuristic",
    note: "Estimated checkout charge, not a current statutory rate. Classification, address and date matter; confirmed taxesAndFeesCost replaces all tax/fee estimates.",
  })

const estimateShippingOption = (
  carrier: ShippingCarrier,
  order: ShippedOrder & { weightKg: number },
): ShippingOption => {
  const prices = landedCostPrices.carriers[carrier]
  const taxLineItems = [
    createMerchandiseTax({
      key: "import_taxes",
      label: "Import duties and taxes",
      rate: order.importTaxRate ?? landedCostPrices.importTaxRate,
      uncertainRate: order.importTaxRate === undefined,
      merchandise: order.merchandise,
    }),
    createQuoteLineItem({
      category: "shipping_and_taxes",
      key: "disbursement_fee",
      label: "Duty and tax disbursement fee",
      cost: prices.disbursementFee,
      confidence: "heuristic",
      lowCost: 0,
      highCost: prices.disbursementFee * 2,
      note: "Historical carrier fee; current fees depend on checkout.",
    }),
    createMerchandiseTax({
      key: "sales_tax",
      label: "Sales tax",
      rate: order.salesTaxRate,
      uncertainRate: order.isDefaultSalesTaxRate !== false,
      merchandise: order.merchandise,
    }),
  ]
  const lineItems = [
    estimateShippingLineItem(carrier, order),
    ...(carrier === order.selectedCarrier &&
    order.taxesAndFeesCost !== undefined
      ? [
          createQuoteLineItem({
            category: "shipping_and_taxes",
            key: "taxes_and_fees",
            label: "Duties, taxes and fees (checkout total)",
            cost: order.taxesAndFeesCost,
            confidence: "quoted",
            note: "Combined checkout amount, excluding freight. No unverified allocation to import tax, sales tax or disbursement fees.",
          }),
        ]
      : taxLineItems),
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
  for (const [name, value] of Object.entries({
    shippingCost: order.shippingCost,
    shippingWeightKg: order.shippingWeightKg,
    taxesAndFeesCost: order.taxesAndFeesCost,
    importTaxRate: order.importTaxRate,
    salesTaxRate: order.salesTaxRate,
  })) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error(`${name} must be a finite number of at least 0`)
    }
  }
  const weightKg = order.shippingWeightKg ?? estimateOrderWeightKg(order)
  return CARRIERS.map((carrier) =>
    estimateShippingOption(carrier, { ...order, weightKg }),
  )
}
