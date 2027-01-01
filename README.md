# circuit-json-to-jlcpcb-quote

Convert [Circuit JSON](https://github.com/tscircuit/circuit-json) into a JLCPCB
manufacturing quote.

The estimate covers bare PCBs, the charges JLCPCB engineers add after review
(such as the 4-wire Kelvin test for small vias), assembly fees and parts.
The grand total includes estimated US freight, duties, fees and sales tax.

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

## Panels

Set `panelDesigns` to the number of distinct designs on one ordered panel.
Omitting the count keeps single-board prices and records
`order.panelDesigns: 1` and `order.panelDesignsAssumed: true`. The summary
and warnings identify that assumption. Enter 1 to confirm a single design.
For example, ten copies of a panel with six positions
and three designs use `quantity: 10, assembledQuantity: 2, panelDesigns: 3`.
The estimator calculates assembly and fabrication panel fees separately.
Both apply once per additional design across the order.

For customer panels, start with just the design count. The automatic PCB
estimate covers 5 or 10 panels, 2–10 distinct designs, 2 or 4 layers,
1.6 mm FR4, each side 20–100 mm, and leaded or lead-free HASL. It assumes
standard green boards, standard copper and normal turnaround. It excludes
expedite fees. The limits describe the model's coverage.

The [JLCPCB calculator](https://cart.jlcpcb.com/quote) showed engineering
and board charges instead of a special offer for these customer panels.
The estimator looks up the full Panel charge by layer and design count.
For example, five 100 × 100 mm panels with three designs showed $8.12
for two layers and $33.08 for four. The Board line uses the total ordered
area. Between sampled areas, the estimator interpolates the board charge
and labels the base price calibrated. These are offline samples and
JLCPCB prices can change.

An unknown panel charge or uncertain offer sets `partial: true` on the
quote, summary and carrier options. The amounts are provisional, including
duties and taxes. The summary flags `missingPanelFee` and
`unconfirmedSpecialOffer` identify which costs are uncertain.

## Shipping and taxes

`shippingOptions` compares DHL and UPS for US delivery with duties paid (DDP).
`grandTotal` uses the selected `carrier` (DHL by default).

If you have JLCPCB's checkout breakdown, pass **only the freight line** as
`shippingCost` (`--shipping-cost`). This overrides freight for the selected
carrier. An all-in amount would count duties and fees twice.

Use `shippingWeightKg` (`--weight`) to supply the packed weight for both
carriers. Otherwise `estimateOrderWeightGrams` returns three estimates.

- **PCBs** use the volume of every fabricated board.
- **Components** count only installed parts. Each BOM line uses
  `part.weightGrams` when available, then package, category or reference
  prefix, and finally 0.1 g for an unknown part. Without a BOM the direct
  weight helper estimates component weight from populated board area.
- **Packaging** includes a base parcel, a shared allowance based on board
  area, and wrapping based on each populated board's perimeter. The first
  five use a rate derived from [small-order quotes](https://github.com/tscircuit/fake-web-jlcpcb/tree/75bcded/lib/samples/responses).
  Additional boards use a rate estimated from two 50-board orders.
  Switching PCBA service alone does not change the estimated billable weight.

The offline rates come from the [JLCPCB shipping calculator](https://jlcpcb.com/shipping)
for the US on December 20, 2026. The estimator rounds up to half kilograms
through 20 kg and interpolates missing price brackets for each carrier. Above
20 kg it uses whole kilograms and bulk rates.

For assembled boards, DHL uses checkout samples through 2.5 kg and returns
to calculator rates at 4.5 kg. The lightest sample (Y63) has an inferred
0.5 kg bracket. From 1 billed kg, UPS adds an estimated checkout premium
to the calculator rate. The Economic estimate uses one checkout and the
Standard estimate uses the average difference on two orders. The sample
is small, particularly for heavier parcels. Confirm freight at checkout.

The model adds import duties (35% of merchandise), a carrier disbursement fee
and sales tax (`salesTaxRate` times merchandise) separately. The default
8.625% sales tax comes from tscircuit's orders. Set `salesTaxRate` for the
delivery address. The quote shows these assumptions in `destination.note`.

From the command line:

```sh
bun scripts/quote.ts board.circuit.json --qty 5 --assembled 2 --assembly economic
```

An existing fabrication export can be quoted directly with
`quoteFabricationFiles`, or:

```sh
bun scripts/quote-fabrication-files.ts unzipped-export/ --qty 5 --assembled 5
```

Use one export at a time. The folder command and quote page keep numbered
inner layers (`.G1`, `.G2`, etc.) and ignore macOS metadata. They flatten
directories, so files with the same name (ignoring case) must have identical
contents. Conflicting copies stop the quote, even if one copy is empty.
An empty or whitespace-only copper file also stops the quote. A Gerber
with a header and end marker but no drawn features still counts as a layer.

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
  lines. The result lists them in `quote.excludedBomLines`, sets
  `summary.excludedParts` and marks the quote, summary and carrier totals
  as partial. If every BOM line is excluded, assembly estimation fails.
  Economic and Standard requests require a nonempty BOM.
  Request `assembly: "none"` explicitly to price bare boards.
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
- `calibrated`: fitted to calculator samples or shipped orders.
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
