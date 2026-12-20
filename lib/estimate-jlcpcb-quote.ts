import { roundToCents } from "./estimate/create-quote-line-item"
import { estimateAdditionalFees } from "./estimate/estimate-additional-fees"
import {
  estimateAssemblyOption,
  sumLineItems,
} from "./estimate/estimate-assembly-option"
import { buildQuoteSummary } from "./estimate/build-quote-summary"
import { estimateBarePcb } from "./estimate/estimate-bare-pcb"
import { formatPercent } from "./estimate/format-percent"
import { estimateShippingOptions } from "./estimate/estimate-shipping-options"
import { getOrderQuantities } from "./estimate/get-order-quantities"
import {
  getEconomicUnavailableReasons,
  selectAssemblyType,
} from "./estimate/select-assembly-type"
import {
  JLCPCB_PRICE_TABLE_VERSION,
  landedCostPrices,
  orderDefaults,
} from "./jlcpcb-price-table"
import type {
  AssemblyOption,
  BoardFeatures,
  JlcpcbQuote,
  JlcpcbQuoteOptions,
  PricedBomLine,
} from "./types"

const ASSEMBLY_SERVICES: AssemblyOption["assembly"][] = ["economic", "standard"]

/**
 * Price a board from its features and priced BOM. Pure: no network, so real
 * orders can be replayed against it in tests.
 *
 * The quote keeps three things apart: board fabrication at the standard
 * price, additional fees the design triggers (each with its reason and how
 * to avoid it), and assembly, priced for both Economic and Standard PCBA.
 */
export const estimateJlcpcbQuote = (order: {
  features: BoardFeatures
  bom: PricedBomLine[]
  options?: JlcpcbQuoteOptions
  excludedBomLines?: JlcpcbQuote["excludedBomLines"]
  warnings?: string[]
}): JlcpcbQuote => {
  const { features, bom } = order
  const options = order.options ?? {}
  const { quantity, assembledQuantity: requestedAssembledQuantity } =
    getOrderQuantities(options)
  const surfaceFinish = options.surfaceFinish ?? orderDefaults.surfaceFinish

  const fabrication = estimateBarePcb({
    features,
    quantity,
    surfaceFinish,
    confirmProductionFile: options.confirmProductionFile !== false,
  })
  const review = estimateAdditionalFees({
    features,
    quantity,
    boardCost: fabrication.boardCost,
  })

  const assembly = selectAssemblyType({
    features,
    bom,
    assembledQuantity: requestedAssembledQuantity,
    requestedAssembly: options.assembly,
  })
  const assembledQuantity = assembly === "none" ? 0 : requestedAssembledQuantity
  const assemblyOptions =
    assembly === "none"
      ? []
      : ASSEMBLY_SERVICES.map((service) =>
          estimateAssemblyOption({
            assembly: service,
            features,
            bom,
            assembledQuantity,
            options,
          }),
        )
  const selectedOption = assemblyOptions.find(
    (option) => option.assembly === assembly,
  )

  const lineItems = [
    ...fabrication.lineItems,
    ...review.additionalFees,
    ...(selectedOption?.lineItems ?? []),
  ]
  const fabricationTotal = sumLineItems(fabrication.lineItems, "cost")
  const merchandise = {
    total: sumLineItems(lineItems, "cost"),
    lowTotal: sumLineItems(lineItems, "lowCost"),
    highTotal: sumLineItems(lineItems, "highCost"),
  }
  const carrier = options.carrier ?? orderDefaults.carrier
  const salesTaxRate =
    options.salesTaxRate ?? landedCostPrices.defaultSalesTaxRate
  const importTaxRate = options.importTaxRate ?? landedCostPrices.importTaxRate
  const isDefaultSalesTaxRate = options.salesTaxRate === undefined
  const shippingOptions = estimateShippingOptions({
    features,
    quantity,
    assembledQuantity,
    merchandise,
    selectedCarrier: carrier,
    shippingCost: options.shippingCost,
    taxesAndFeesCost: options.taxesAndFeesCost,
    importTaxRate: options.importTaxRate,
    isDefaultSalesTaxRate,
    shippingWeightKg: options.shippingWeightKg,
    salesTaxRate,
  })
  const selectedShipping = shippingOptions.find(
    (option) => option.carrier === carrier,
  )
  if (!selectedShipping) throw new Error(`No shipping option for ${carrier}`)
  return {
    currency: "USD",
    priceTableVersion: JLCPCB_PRICE_TABLE_VERSION,
    order: { quantity, assembledQuantity, assembly, surfaceFinish, carrier },
    features,
    destination: {
      country: "US",
      importTaxRate,
      salesTaxRate,
      isDefaultSalesTaxRate,
      note: `Shipping and taxes assume delivery to the United States with duties paid. Freight excludes the separately listed checkout duties, taxes and fees. ${options.taxesAndFeesCost !== undefined ? "The selected carrier uses the supplied combined checkout tax/fee amount; other carriers remain estimates." : `Taxes are estimates: ${formatPercent(importTaxRate)} import charges${options.importTaxRate === undefined ? " (historical assumption, not a universal tariff)" : " (supplied rate)"} and ${formatPercent(salesTaxRate)} sales tax${isDefaultSalesTaxRate ? " (historical address; set the rate for your delivery address)" : " (supplied address rate)"}.`} Other destinations are not modelled.`,
    },
    summary: buildQuoteSummary({
      quantity,
      assembledQuantity,
      fabricationLineItems: fabrication.lineItems,
      additionalFees: review.additionalFees,
      selectedAssembly: selectedOption,
      economicUnavailableReasons:
        assembly === "none"
          ? []
          : getEconomicUnavailableReasons({
              features,
              bom,
              assembledQuantity,
            }),
      selectedShipping,
    }),
    fabricationLineItems: fabrication.lineItems,
    fabricationTotal,
    fabricationPerBoard: roundToCents(fabricationTotal / quantity),
    additionalFees: review.additionalFees,
    additionalFeesTotal: sumLineItems(review.additionalFees, "cost"),
    assemblyOptions,
    assemblyTotal: selectedOption?.total ?? 0,
    lineItems,
    bom: assembly === "none" ? [] : bom,
    excludedBomLines: order.excludedBomLines ?? [],
    ...merchandise,
    shippingOptions,
    grandTotal: selectedShipping.grandTotal,
    lowGrandTotal: selectedShipping.lowGrandTotal,
    highGrandTotal: selectedShipping.highGrandTotal,
    warnings: [
      ...(order.warnings ?? []),
      ...(options.shippingCost === undefined
        ? [
            "Freight is a heuristic, not a live carrier quote; bulk rate tiers are unavailable. Verify the selected carrier at checkout.",
          ]
        : []),
      ...(options.shippingWeightKg === undefined
        ? [
            "Billable weight uses estimated material, components and packing; component heights/masses, assembly panels and carton dimensions are unknown. Supply shippingWeightKg from checkout, especially for flex/stiffeners or tall/heavy parts.",
          ]
        : []),
      ...(options.taxesAndFeesCost === undefined
        ? [
            "Import charges, sales tax base and carrier fees may differ from historical orders. Supply the combined taxesAndFeesCost from checkout to replace the estimated tax/fee lines.",
          ]
        : []),
      ...fabrication.warnings,
      ...review.warnings,
      ...(selectedOption?.warnings ?? []),
    ],
  }
}
