import { expect, test } from "bun:test"
import { roundToCents } from "lib/estimate/create-quote-line-item"
import {
  estimateJlcpcbQuote,
  formatJlcpcbQuote,
  type JlcpcbQuoteOptions,
  type ShippingOption,
} from "lib/index"
import { nema17BomAt100, nema17Features } from "./fixtures/nema17"

const quoteNema17 = (
  quantity: 100 | 200,
  options: Pick<
    JlcpcbQuoteOptions,
    "carrier" | "shippingCost" | "shippingWeightKg"
  > = {},
) =>
  estimateJlcpcbQuote({
    features: nema17Features,
    bom: nema17BomAt100,
    options: { quantity, assembledQuantity: quantity, ...options },
  })

test("tsci quote estimate --quantity 100 --assembled 100 on the NEMA17 driver", () => {
  // Keep the CLI summary and the total returned to API callers in sync.
  const quote = quoteNema17(100)
  expect(quote.summary.grandTotal.total).toBe(quote.grandTotal)
  const [summary] = formatJlcpcbQuote(quote).split("\n\nDETAILS\n")
  expect(summary).toMatchInlineSnapshot(`
    "JLCPCB estimate (prices as of 2026-12-22, USD, delivery to the US with duties paid)
    Board: 42.3 x 42.32 mm, 4 layers, 1.6mm fr4, hasl_lead_free
    Vias: 127, smallest 0.3/0.5 mm

                                                               Total                   Per board
      PCB fabrication, 100 boards                             $53.40                 $0.53 / PCB
      Assembly, Standard PCBA                                $110.59     $1.11 / assembled board
      Parts                                                  $165.60     $1.66 / assembled board
      Est. freight only, DHL Express (DDP) 4.902kg            $78.73     $0.79 / assembled board
      Import duties and taxes (35% of merchandise)           $115.36     $1.15 / assembled board
      Duty and tax disbursement fee                            $7.52     $0.08 / assembled board
      Sales tax (8.625% of merchandise)                       $28.43     $0.28 / assembled board
      ------------------------------------------------------------------------------------------
      Grand total                                            $559.63     $5.60 / assembled board
                                          (range $503.22 to $625.03)

      Shipping and taxes assume delivery to the United States with duties paid: 35% import duties and 8.625% sales tax (the rate on tscircuit's orders; it depends on the delivery address). Other destinations are not modelled."
  `)
})

const compareFreight = (option: ShippingOption, observed: number) => {
  const freight = option.lineItems.find((item) => item.key === "shipping")
  if (!freight) throw new Error(`Missing freight for ${option.service}`)
  return {
    carrier: option.carrier,
    weightKg: option.weightKg,
    estimated: freight.cost,
    observed,
    difference: roundToCents(freight.cost - observed),
  }
}

// https://jlcpcb.com/shipping, United States, DDP, 2026-12-20, USD.
// Use the same input weight to isolate carrier rates from weight estimation.
// 10.16 kg came from the original CLI run. Actual packed weight is unknown.
const calculatorFreight = { dhl: 248.89, ups: 120.76 }

test("at 10.16 kg only UPS adds a Standard PCBA adjustment to the calculator", () => {
  const quote = quoteNema17(100, { shippingWeightKg: 10.16 })
  expect(
    quote.shippingOptions.map((option) =>
      compareFreight(option, calculatorFreight[option.carrier]),
    ),
  ).toMatchInlineSnapshot(`
    [
      {
        "carrier": "dhl",
        "difference": 0,
        "estimated": 248.89,
        "observed": 248.89,
        "weightKg": 10.16,
      },
      {
        "carrier": "ups",
        "difference": 38.28,
        "estimated": 159.04,
        "observed": 120.76,
        "weightKg": 10.16,
      },
    ]
  `)
})

test("200 assembled boards with automatic weight compared with a JLCPCB UPS quote", () => {
  // US UPS Express Saver (DDP), 2026-12-18. Freight only. No weight was recorded.
  // The 100-board parts prices have no bearing on the carrier rate.
  const quote = quoteNema17(200, { carrier: "ups" })
  const ups = quote.shippingOptions.find((option) => option.carrier === "ups")
  if (!ups) throw new Error("Missing UPS shipping option")
  const comparison = compareFreight(ups, 153.45)
  expect(Math.abs(comparison.difference)).toBeLessThan(1)
  expect(comparison).toMatchInlineSnapshot(`
    {
      "carrier": "ups",
      "difference": 0.38,
      "estimated": 153.83,
      "observed": 153.45,
      "weightKg": 9.655,
    }
  `)
})

test.each([{ shippingCost: 0 }, { shippingCost: calculatorFreight.dhl }])(
  "DHL freight of $shippingCost USD leaves duties, fees and sales tax unchanged",
  ({ shippingCost }) => {
    const original = quoteNema17(100)
    const updated = quoteNema17(100, { shippingCost })
    const freight = original.summary.rows.find((row) => row.key === "shipping")
    if (!freight) throw new Error("Missing shipping row")
    const updatedFreight = updated.summary.rows.find(
      (row) => row.key === "shipping",
    )
    expect(updatedFreight?.label).toBe("Freight only, DHL Express (DDP)")
    expect(updated.summary.rows).toEqual(
      original.summary.rows.map((row) =>
        row.key === "shipping"
          ? expect.objectContaining({ key: "shipping", total: shippingCost })
          : row,
      ),
    )
    expect(updated.grandTotal).toBeCloseTo(
      original.grandTotal - freight.total + shippingCost,
      2,
    )
  },
)

test("100 bare boards use the PCB weight without assembly packing", () => {
  const quote = estimateJlcpcbQuote({
    features: nema17Features,
    bom: [],
    options: { quantity: 100, assembly: "none" },
  })
  // The JLCPCB quote page reported 0.75 kg for these dimensions.
  expect(quote.shippingOptions[0]?.weightKg).toBeCloseTo(0.75, 2)
})
