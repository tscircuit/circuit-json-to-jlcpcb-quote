# circuit-json-to-jlcpcb-quote

Convert [Circuit JSON](https://github.com/tscircuit/circuit-json) into a JLCPCB
manufacturing quote.

The estimate covers bare PCBs, the charges JLCPCB engineers add after review
(such as the 4-wire Kelvin test for small vias), assembly fees and parts.
Shipping, duties and taxes are estimated separately.

## Installation

Releases are published to GitHub Packages and served from jscdn, so no registry
configuration or token is needed:

```sh
bun add https://jscdn.tscircuit.com/@tscircuit/circuit-json-to-jlcpcb-quote/0.0.2.tgz
```

## Usage

```ts
import {
  convertCircuitJsonToJlcpcbQuote,
  formatJlcpcbQuote,
} from "@tscircuit/circuit-json-to-jlcpcb-quote"

const quote = await convertCircuitJsonToJlcpcbQuote({
  circuitJson,
  quantity: 5,
  assembledQuantity: 2,
  assembly: "auto", // "economic" | "standard" | "none"
  surfaceFinish: "hasl_leaded", // "hasl_lead_free" | "enig"
})

console.log(formatJlcpcbQuote(quote))
```

`quote.summary` lists every expense on one table, each with its total and
per-board price, and ends with a grand total that includes shipping and
taxes. Fabrication is per PCB; everything else is per assembled board (or per
PCB without assembly). The text output and the quote page show it first.

Assembled boards may be fewer than PCBs (the rest stay bare), never more.

The quote keeps three things apart:

- **Board fabrication** at the standard price: `fabricationTotal` and
  `fabricationPerBoard`.
- **Additional fees** the design triggers, such as small-via drilling and
  4-wire Kelvin testing: `additionalFees`, each with a `reason` and `howToAvoid`,
  and `additionalFeesTotal`. They are not part of the fabrication or assembly
  price.
- **Assembly**, priced for both services in `assemblyOptions` (Economic and
  Standard PCBA, each with `total` and `perBoard`). A service JLCPCB does not
  offer for the board carries an `unavailableReason` instead.

`total` is JLCPCB's "Merchandise Total": fabrication + additional fees + the
service in `order.assembly`.

## Shipping and taxes

`shippingOptions` adds what JLCPCB's checkout charges on top for delivery to
the US with duties paid, for DHL and UPS side by side, and `grandTotal` uses
`carrier` (DHL by default):

- **Shipping:** `shippingCost` means freight only, excluding separately billed
  duties, taxes and fees, including for a DDP service. DDP describes who settles
  duties; it does not prove the checkout freight line includes them. The
  historical checkouts in the tests show separate freight and tax/fee lines.
- **Confirmed checkout taxes:** pass `taxesAndFeesCost` for the selected `carrier`
  to replace **all** estimated import, sales tax and disbursement lines with one
  combined checkout amount. It excludes freight. No allocation to individual
  taxes is invented, and the other carrier remains estimated. A confirmed zero
  is respected. Do not pass an all-inclusive delivery amount as freight and then
  add its taxes again.
- **Unconfirmed taxes:** the default 35% import-charge and 8.625% sales-tax rates
  are historical observations, not universal/current tariffs. `importTaxRate`
  and `salesTaxRate` accept address/classification-specific estimates. The
  merchandise-only tax base is also a historical assumption. Fees and taxes
  remain heuristic; default rates carry sensitivity ranges (50–150% of the
  historical charge, not guaranteed limits). A supplied rate removes that rate
  sensitivity, but does not confirm a checkout charge or its taxable base.

Only US delivery with duties paid is modelled. `quote.destination.note` and
warnings state the assumptions. Historical checkout central values still replay
within two cents; that does not validate other dates, destinations, classifications
or quantities. Use checkout amounts when available.

### Billable weight and freight coverage

`shippingWeightKg` overrides the estimated **billable** weight, not just PCB mass.
Otherwise the model uses substrate volume/density and a conservative full-copper
mass allowance, plus an area-based component allowance. Packed volume is estimated
from ordered PCB thickness, a per-assembled-board packing height and void space.
The larger of gross and dimensional weight, plus a carton allowance, is used.
This replaces the old 87g per assembled board regardless of area.

FR4 density and default copper thicknesses come from [JLCPCB's material
comparison](https://jlcpcb.com/blog/aluminum-pcbs-vs-traditional-fr4-thermal-analysis)
and [copper guide](https://jlcpcb.com/help/article/jlcpcb-copper-weight).
JLCPCB's [quote page](https://cart.jlcpcb.com/quote) describes using the larger
of gross and volume weight; [DHL](https://dct.dhl.com/help) documents the
5000 cm3/kg divisor. Component mass (0.3g/cm2), protective spacing (20mm),
void factor (1.5), and carton mass (150g bare / 350g assembled) are explicit
**heuristics**, not supplier packing specifications or a fit to the NEMA17 quote.
Tall connectors, heatsinks, retained panels and flex stiffeners need checkout
weight. The dimensional divisor is provisionally shared between carriers; actual
carton dimensions, carrier rounding and shipment-specific rules are unknown.

The existing freight observations cover only 0.33–0.968kg. No verified bulk
DHL/UPS rate table is present in the existing order dataset, so the historical
carrier lines remain provisional, with a wider 50–200% sensitivity range when
weight is estimated or outside that interval. No bulk tier or carrier price
ranking is claimed. JLCPCB [confirms freight depends on destination, weight and
method, with final cost at checkout](https://jlcpcb.com/help/article/how-much-does-shipping-cost).
The ranges are not accuracy guarantees.
From the command line:

```sh
bun scripts/quote.ts board.circuit.json --qty 5 --assembled 2 --assembly economic
```

An existing fabrication export can be quoted directly with
`quoteFabricationFiles`, or:

```sh
bun scripts/quote-fabrication-files.ts unzipped-export/ --qty 5 --assembled 5
```

## Quote page

![Quote page summary](docs/quote-page-summary.png)

`site/` is a drag-and-drop page: drop a fabrication zip, loose Gerber and
drill files with `bom.csv` and `pick_and_place.csv`, or a Circuit JSON file,
and it shows the summary table first, with the details folded below. It runs entirely in the browser (jlcsearch allows
cross-origin requests), so it is a static site:

```sh
bun run build:site   # writes site/dist
```

`vercel.json` builds and serves it on Vercel.

## How it works

Circuit JSON is quoted the way JLCPCB quotes an order: from fabrication files.

1. `convertCircuitJsonToFabricationFiles` generates Gerbers, drill files,
   `bom.csv` and `pick_and_place.csv` with the same converters and options as
   the tscircuit.com fabrication export and `tsci export -f gerbers`.
2. `getQuoteInputsFromFabricationFiles` reads size, layers, vias, holes,
   trace widths, paste openings and the BOM back out of those files.
3. `lookupJlcParts` prices each BOM line from
   [jlcsearch](https://jlcsearch.tscircuit.com): price tiers, stock, whether
   the part is basic or preferred, and its footprint's pads. Resistors and
   capacitors with no part number are matched by rating and package.
4. `estimateJlcpcbQuote` applies the prices and rules in
   `lib/jlcpcb-price-table.ts`. It is pure, so real orders are replayed
   against it in the tests.

Board thickness and material are order-form choices the files do not carry;
they are read from the `pcb_board` element.

## It refuses instead of guessing

A quote that silently leaves something out comes out low, so these throw:

- a BOM line that cannot be priced (no part number or no matching catalog part).
  Pass `unresolvedParts: "exclude"` to quote without those
  lines; they are then listed in `quote.excludedBomLines`.
- a part lookup that fails or answers in an unexpected shape
- a board with no price in the table: a layer count, rigid thickness,
  material or surface finish that has not been priced

If jlcsearch prices a part but has no footprint, the part stays in the quote.
Assembly assumes one manual solder joint per placement and reports a warning.

## Part prices

The calculator uses jlcsearch's catalog price tiers for the total billed
quantity of each unique part across the assembled boards. If jlcsearch
only provides a unit price, the calculator uses that price for every piece.
Spares for extended parts are estimated unless the part has explicit
billing details (`JlcPart.billing`).

## Confidence

Each line item carries a confidence:

- `published`: taken from JLCPCB's help pages.
- `quoted`: read off a live JLCPCB quote page.
- `calibrated`: fitted to tscircuit's own shipped orders.
- `heuristic`: an approximation with a wide low/high range. Bare-PCB prices
  for 1-2 layer boards over 100x100mm, more than 5 pieces, 6+ layers, ENIG
  and all flex boards are heuristic today.

## Development

```sh
bun install
bun test
bun run typecheck
bun run format
```

The package ships its TypeScript source from `lib/` and has no build step.
Every push to `main` after the first publishes a new version, so replace
`0.0.2` above with the version in `package.json`.
