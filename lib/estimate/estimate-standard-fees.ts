import { assemblyPrices } from "../jlcpcb-price-table"
import type { QuoteLineItem } from "../types"
import { createQuoteLineItem } from "./create-quote-line-item"
import type { AssemblyOrder } from "./estimate-assembly-fees"
import { estimateFlexFixtures } from "./estimate-flex-fixtures"
import { estimateXray } from "./estimate-xray"
import { isHandSoldered } from "./is-hand-soldered"

export const estimateStandardFees = (order: AssemblyOrder): QuoteLineItem[] => {
  const prices = assemblyPrices.standard
  const { features } = order
  const isDoubleSided = features.sidesWithComponents.length > 1
  const loadedPartCount = new Set(
    order.bom
      .filter((line) => !isHandSoldered(line))
      .map((line) => line.part.lcsc),
  ).size
  const boardAreaCm2 = (features.widthMm * features.heightMm) / 100
  return [
    createQuoteLineItem({
      category: "assembly",
      key: "setup",
      label: `Setup fee (${isDoubleSided ? "both sides" : "one side"})`,
      cost: isDoubleSided ? prices.setupDoubleSide : prices.setupSingleSide,
      confidence: "published",
    }),
    createQuoteLineItem({
      category: "assembly",
      key: "stencil",
      label: "Stencil",
      cost: isDoubleSided ? prices.stencilDoubleSide : prices.stencilSingleSide,
      confidence: "published",
    }),
    createQuoteLineItem({
      category: "assembly",
      key: "feeder_loading",
      label: `Parts loading (${loadedPartCount} unique parts)`,
      cost: loadedPartCount * prices.feederLoadingPerPart,
      confidence: "published",
    }),
    createQuoteLineItem({
      category: "assembly",
      key: "packaging",
      label: "Packaging",
      cost: prices.packagingBase + prices.packagingPerCm2 * boardAreaCm2,
      confidence: "published",
    }),
    ...estimateFlexFixtures(order),
    ...estimateXray(order),
  ]
}
