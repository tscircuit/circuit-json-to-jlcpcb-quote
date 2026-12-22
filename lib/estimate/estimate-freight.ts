import { landedCostPrices } from "../jlcpcb-price-table"
import type { ShippingCarrier } from "../types"

const { freightBrackets, assembledFreight, carriers } = landedCostPrices

// Between the lightest checkout and the return to calculator pricing,
// interpolate using only checkout samples. At a shared bracket, checkout wins.
const getRates = (carrier: ShippingCarrier) => {
  const bare = freightBrackets.map((rate) => ({
    kg: rate.kg,
    usd: rate[carrier],
  }))
  const { checkouts, resumeCalculatorKg } = assembledFreight[carrier]
  const calculator = bare.filter(({ kg }) => {
    if (checkouts.some((sample) => sample.kg === kg)) return false
    return kg < checkouts[0].kg || kg >= resumeCalculatorKg
  })
  const assembled = [...checkouts, ...calculator].sort((a, b) => a.kg - b.kg)
  return { bare, assembled }
}

const freight = { dhl: getRates("dhl"), ups: getRates("ups") }

/** Round the weight up before interpolating between sampled billing brackets. */
export const estimateFreight = (
  carrier: ShippingCarrier,
  weightKg: number,
  hasAssembly: boolean,
) => {
  const billedKg =
    weightKg > 20 ? Math.ceil(weightKg) : Math.ceil(weightKg * 2) / 2
  const rates = hasAssembly ? freight[carrier].assembled : freight[carrier].bare
  const upper = rates.find(({ kg }) => kg >= billedKg)
  if (!upper) return billedKg * carriers[carrier].bulkFreightPerKg
  const lower = rates.findLast(({ kg }) => kg < billedKg)
  if (!lower) return upper.usd
  const fraction = (billedKg - lower.kg) / (upper.kg - lower.kg)
  return lower.usd + fraction * (upper.usd - lower.usd)
}
