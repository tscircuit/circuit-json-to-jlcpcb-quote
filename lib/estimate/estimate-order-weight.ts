import { landedCostPrices } from "../jlcpcb-price-table"
import type { AssemblyType, BoardFeatures, PricedBomLine } from "../types"
import { estimateComponentGramsPerBoard } from "./estimate-component-weight"
import { getEconomicUnavailableReasons } from "./select-assembly-type"

export interface WeightInputs {
  features: BoardFeatures
  quantity: number
  assembledQuantity: number
  assembly?: AssemblyType
  bom?: PricedBomLine[]
}

const { weight } = landedCostPrices

/** Additional wrapping and inserts for populated boards only. */
const estimatePackingGrams = (order: WeightInputs, boardAreaCm2: number) => {
  const { features, assembledQuantity, assembly } = order
  const perimeterMm = 2 * (features.widthMm + features.heightMm)
  const wrapping = weight.wrapGramsPerMm * perimeterMm * assembledQuantity
  // Economic boards share an insert. Assume separate inserts for Standard PCBA.
  const standard = assembly
    ? assembly === "standard"
    : getEconomicUnavailableReasons({
        features,
        assembledQuantity,
        bom: order.bom ?? [],
      }).length > 0
  const inserts = standard ? assembledQuantity : 1
  const insertGrams = Math.min(
    inserts * weight.maxInsertGrams,
    boardAreaCm2 * assembledQuantity * weight.insertGramsPerCm2,
  )
  return wrapping + insertGrams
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
