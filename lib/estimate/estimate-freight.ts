import { landedCostPrices } from "../jlcpcb-price-table"
import type { AssemblyType, ShippingCarrier } from "../types"
import { roundToCents } from "./create-quote-line-item"

const { freightBrackets, assembledDhl, upsFreightAdjustment, carriers } =
  landedCostPrices

const calculatorRates = (carrier: ShippingCarrier) =>
  freightBrackets.map((rate) => ({ kg: rate.kg, usd: rate[carrier] }))

const bare = { dhl: calculatorRates("dhl"), ups: calculatorRates("ups") }
const assembled = {
  dhl: [
    ...assembledDhl.checkouts,
    ...bare.dhl.filter(({ kg }) => kg >= assembledDhl.resumeCalculatorKg),
  ],
  // No assembled checkout confirms the calculator's dip at 2.5 kg.
  // Interpolate between 2 and 3 kg for PCBA.
  ups: bare.ups.filter(({ kg }) => kg !== 2.5),
}

const interpolate = (
  rates: readonly { kg: number; usd: number }[],
  billedKg: number,
  bulkFreightPerKg: number,
) => {
  const upper = rates.find(({ kg }) => kg >= billedKg)
  if (!upper) return billedKg * bulkFreightPerKg
  const lower = rates.findLast(({ kg }) => kg < billedKg)
  if (!lower) return upper.usd
  const fraction = (billedKg - lower.kg) / (upper.kg - lower.kg)
  return lower.usd + fraction * (upper.usd - lower.usd)
}

/** Round the weight up before interpolating between sampled billing brackets. */
export const estimateFreight = (
  carrier: ShippingCarrier,
  weightKg: number,
  assembly: AssemblyType,
) => {
  const billedKg =
    weightKg > 20 ? Math.ceil(weightKg) : Math.ceil(weightKg * 2) / 2
  const rates = assembly === "none" ? bare[carrier] : assembled[carrier]
  const base = interpolate(rates, billedKg, carriers[carrier].bulkFreightPerKg)
  // Retain the calculator rate below the lightest UPS checkout bracket.
  if (carrier !== "ups" || assembly === "none" || billedKg < 1) return base
  return roundToCents(base) + upsFreightAdjustment[assembly]
}
