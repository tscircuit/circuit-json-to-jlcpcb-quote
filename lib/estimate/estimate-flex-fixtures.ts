import { assemblyPrices } from "../jlcpcb-price-table"
import type { QuoteLineItem } from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import type { AssemblyOrder } from "./estimate-assembly-fees"

export const estimateFlexFixtures = (order: AssemblyOrder): QuoteLineItem[] => {
  const prices = assemblyPrices.standard
  if (order.features.material !== "flex") return []
  const tier = prices.flexFixtureTiers.find(
    (candidate) => order.assembledQuantity <= candidate.maxBoards,
  )
  if (!tier) {
    throw new Error(`No fixture count for ${order.assembledQuantity} boards`)
  }
  return [
    createQuoteLineItem({
      category: "assembly",
      key: "fixture",
      label: `Flex assembly fixtures (${tier.fixtures})`,
      cost: tier.fixtures * prices.flexFixturePrice,
      confidence: "published",
    }),
  ]
}
