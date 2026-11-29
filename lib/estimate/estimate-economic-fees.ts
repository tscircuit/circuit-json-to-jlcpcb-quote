import { assemblyPrices } from "../jlcpcb-price-table"
import type { QuoteLineItem } from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import type { AssemblyOrder } from "./estimate-assembly-fees"
import { isHandSoldered } from "./is-hand-soldered"

export const estimateEconomicFees = (order: AssemblyOrder): QuoteLineItem[] => {
  const prices = assemblyPrices.economic
  const uniquePartCount = new Set(order.bom.map((line) => line.part.lcsc)).size
  const extendedPartCount = new Set(
    order.bom
      .filter(
        (line) =>
          !line.part.isBasic && !line.part.isPreferred && !isHandSoldered(line),
      )
      .map((line) => line.part.lcsc),
  ).size
  const loadingCost = extendedPartCount * prices.feederLoadingPerExtendedPart
  const lineItems = [
    createQuoteLineItem({
      category: "assembly",
      key: "setup",
      label: "Setup fee",
      cost: prices.setup,
      confidence: "quoted",
    }),
    createQuoteLineItem({
      category: "assembly",
      key: "stencil",
      label: "Stencil",
      cost: prices.stencil,
      confidence: "quoted",
    }),
    createQuoteLineItem({
      category: "assembly",
      key: "feeder_loading",
      label: `Extended parts loading (${extendedPartCount} of ${uniquePartCount} unique parts)`,
      cost: loadingCost,
      confidence: "quoted",
    }),
  ]
  if (order.options.nitrogenReflow !== false) {
    lineItems.push(
      createQuoteLineItem({
        category: "assembly",
        key: "nitrogen_reflow",
        label: "Nitrogen reflow soldering",
        cost: prices.nitrogenReflow,
        confidence: "quoted",
      }),
    )
  }
  return lineItems
}
