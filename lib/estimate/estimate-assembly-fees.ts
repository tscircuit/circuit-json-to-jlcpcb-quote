import { assemblyPrices } from "../jlcpcb-price-table"
import type {
  BoardFeatures,
  JlcpcbQuoteOptions,
  PricedBomLine,
  QuoteLineItem,
} from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import { estimateEconomicFees } from "./estimate-economic-fees"
import { estimateJointFees } from "./estimate-joint-fees"
import { estimateStandardFees } from "./estimate-standard-fees"

export interface AssemblyOrder {
  features: BoardFeatures
  bom: PricedBomLine[]
  assembly: "economic" | "standard"
  assembledQuantity: number
  options: Pick<
    JlcpcbQuoteOptions,
    "xrayInspection" | "confirmPartsPlacement" | "nitrogenReflow"
  >
}

export const estimateAssemblyFees = (order: AssemblyOrder): QuoteLineItem[] => {
  const lineItems = [
    ...(order.assembly === "economic"
      ? estimateEconomicFees(order)
      : estimateStandardFees(order)),
    ...estimateJointFees(order),
  ]
  if (order.options.confirmPartsPlacement !== false) {
    lineItems.push(
      createQuoteLineItem({
        category: "assembly",
        key: "confirm_parts_placement",
        label: "Confirm parts placement",
        cost: assemblyPrices.confirmPartsPlacement,
        confidence: "published",
      }),
    )
  }
  return lineItems
}
