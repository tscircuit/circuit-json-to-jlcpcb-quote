import { landedCostPrices } from "../jlcpcb-price-table"
import type { AssemblyType, BoardFeatures, PricedBomLine } from "../types"
import { estimateComponentGramsPerBoard } from "./estimate-component-weight"

export interface WeightInputs {
  features: BoardFeatures
  quantity: number
  assembledQuantity: number
  assembly?: AssemblyType
  bom?: PricedBomLine[]
}

const { weight } = landedCostPrices

/** JLCPCB's billable packing allowance, estimated independently of service. */
const estimatePackingGrams = (order: WeightInputs, boardAreaCm2: number) => {
  const { features, assembledQuantity } = order
  const perimeterMm = 2 * (features.widthMm + features.heightMm)
  const firstBoards = Math.min(assembledQuantity, weight.smallBatchQuantity)
  const extraBoards = assembledQuantity - firstBoards
  const wrapping =
    perimeterMm *
    (firstBoards * weight.wrapGramsPerMm +
      extraBoards * weight.extraBoardWrapGramsPerMm)
  // The two- and five-board quotes share the same area allowance.
  const inserts =
    boardAreaCm2 * Math.min(assembledQuantity, 2) * weight.insertGramsPerCm2
  return wrapping + inserts
}

/** The three terms are independent. Keep fractional grams until the final sum. */
export const estimateOrderWeightGrams = (order: WeightInputs) => {
  const { features, quantity, assembledQuantity, bom } = order
  const boardAreaCm2 = (features.widthMm * features.heightMm) / 100
  const pcbGrams =
    weight.bareGramsPerCm2PerMm * boardAreaCm2 * features.thicknessMm * quantity
  if (!assembledQuantity || order.assembly === "none") {
    return {
      pcbGrams,
      componentGrams: 0,
      packagingGrams: weight.packagingGrams,
    }
  }

  const componentGramsPerBoard = bom
    ? estimateComponentGramsPerBoard(bom)
    : weight.missingBomGramsPerCm2 * boardAreaCm2
  return {
    pcbGrams,
    componentGrams: componentGramsPerBoard * assembledQuantity,
    packagingGrams:
      weight.packagingGrams + estimatePackingGrams(order, boardAreaCm2),
  }
}

/** Billable weight before the carrier rounds to its next price bracket. */
export const estimateOrderWeightKg = (order: WeightInputs): number => {
  const { pcbGrams, componentGrams, packagingGrams } =
    estimateOrderWeightGrams(order)
  return Math.round(pcbGrams + componentGrams + packagingGrams) / 1000
}
