import { assemblyPrices } from "../jlcpcb-price-table"
import type { QuoteLineItem } from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import type { AssemblyOrder } from "./estimate-assembly-fees"

export const estimateXray = (order: AssemblyOrder): QuoteLineItem[] => {
  const prices = assemblyPrices.standard
  if (order.options.xrayInspection === false) return []
  const inspectedParts = order.bom
    .filter((line) => prices.xrayPackagePattern.test(line.part.package))
    .reduce((count, line) => count + line.quantity, 0)
  if (inspectedParts === 0) return []
  const pieces = inspectedParts * order.assembledQuantity
  const tier = prices.xrayPerPieceTiers.find(
    (candidate) => pieces <= candidate.maxPieces,
  )
  if (!tier) throw new Error(`No X-ray price for ${pieces} pieces`)
  return [
    createQuoteLineItem({
      category: "assembly",
      key: "xray",
      label: `X-ray inspection (${pieces} BGA/LGA/QFN placements)`,
      cost: pieces * tier.pricePerPiece,
      lowCost: 0,
      confidence: "published",
      note: "Optional on the order form",
    }),
  ]
}
