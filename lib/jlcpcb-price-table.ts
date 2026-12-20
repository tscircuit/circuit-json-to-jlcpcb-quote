/**
 * JLCPCB prices (USD) and the rules that trigger them, dated. Every number
 * says where it comes from:
 *
 * - "published": JLCPCB help pages
 *   https://jlcpcb.com/help/article/pcb-assembly-price
 *   https://jlcpcb.com/help/article/In-what-cases-will-there-be-charged-extra
 *   https://jlcpcb.com/help/article/fpc-extra-charges
 *   https://jlcpcb.com/capabilities/flex-pcb-capabilities
 * - "quoted": read off a live JLCPCB quote page (4 layers, 144.5x82mm,
 *   5 pcs, 5 assembled, economic PCBA, 2026-11-10)
 * - "calibrated": fitted to tscircuit's own shipped orders (Y45, Y63) and
 *   supplement notices, see tscircuit/jlcpcb-manufacturing-specs
 *   datasets/jlcpcb
 * - "heuristic": approximation with no primary source yet. These carry a wide
 *   low/high range and should be replaced with real quotes.
 */
import type { LayerCount } from "./types"

export const JLCPCB_PRICE_TABLE_VERSION = "2026-12-20"

/** What the order form is taken to say when the caller does not */
export const orderDefaults = {
  quantity: 5,
  assembledQuantity: 2,
  surfaceFinish: "hasl_lead_free",
  /** Default from the small-order observations; bulk ranking is unknown. */
  carrier: "dhl",
  jlcsearchBaseUrl: "https://jlcsearch.tscircuit.com",
} as const

export const fabricationPrices = {
  /** Special offers apply up to this side length and these quantities */
  specialOfferMaxSideMm: 100,
  specialOffer5PcsMaxQuantity: 5,
  specialOffer10PcsMaxQuantity: 10,
  /** The 5 pcs offer is calibrated up to this layer count */
  calibratedSpecialOfferMaxLayers: 4,
  /** 5 pcs, 1.6mm, leaded HASL. 1-4 layers calibrated, 6 layers published. */
  specialOffer5Pcs: new Map<LayerCount, number>([
    [1, 2],
    [2, 2],
    [4, 7],
    [6, 35],
  ]),
  /** heuristic: 10 pcs */
  specialOffer10Pcs: new Map<LayerCount, number>([
    [1, 5],
    [2, 5],
    [4, 15],
  ]),
  /**
   * Engineering fee + price per m2 of ordered board area, by layer count.
   * 4 layers is quoted ($25 + $7.30 for 0.0592 m2); the rest is heuristic.
   */
  areaPricing: new Map<LayerCount, { engineering: number; perM2: number }>([
    [1, { engineering: 8, perM2: 100 }],
    [2, { engineering: 8, perM2: 110 }],
    [4, { engineering: 25, perM2: 123.2 }],
    [6, { engineering: 45, perM2: 250 }],
    [8, { engineering: 75, perM2: 400 }],
  ]),
  /** Layer counts whose area pricing is quoted rather than heuristic */
  quotedAreaPricingLayers: [4],
  quotedRange: { lowFraction: 0.9, highFraction: 1.15 },
  heuristicRange: { lowFraction: 0.65, highFraction: 1.35 },
  /** 4 layers quoted; 1-2 layers heuristic */
  leadFreeHaslSurcharge: new Map<LayerCount, number>([
    [1, 1],
    [2, 1],
    [4, 5.3],
  ]),
  quotedLeadFreeHaslLayers: [4],
  /** heuristic */
  enigSurcharge: new Map<LayerCount, number>([
    [1, 14.5],
    [2, 14.5],
    [4, 16],
  ]),
  enigRange: { lowFraction: 0.6, highFraction: 1.6 },
  /** quoted: "Confirm Production file: Yes" */
  confirmProductionFile: 1.05,
  /** The only rigid thickness with price data */
  pricedRigidThicknessMm: 1.6,
  /**
   * heuristic: flex (FPC) boards. JLCPCB publishes no flex price table and no
   * tscircuit flex order has been recorded yet, so these are placeholders.
   */
  flex: {
    /** The order form's default for 2-layer flex */
    defaultThicknessMm: 0.11,
    engineering: 15,
    perM2: 600,
    range: { lowFraction: 0.5, highFraction: 1.5 },
    stiffener: 8,
    stiffenerRange: { lowFraction: 0, highFraction: 2.5 },
  },
}

/**
 * Fees JLCPCB adds on top of the standard price because of something in the
 * design. Their engineers add most of them after reviewing the files.
 */
export const additionalFeePrices = {
  fourWireKelvinTest: {
    /** Y45 supplement requested after review, used as an upper estimate */
    price: 54.18,
    /** Quoted: $16.87 for 5 boards and $23.03 for 100, at 70x70mm. */
    quoted: { perOrder: 16.55, perM2: 13.23 },
    viaHoleBelowMm: 0.3,
    viaPadUpToMm: 0.4,
    freeVia: { holeDiameterMm: 0.3, padDiameterMm: 0.45 },
  },
  /**
   * JLCPCB's FR4 capabilities describe the large-pad exemption:
   * https://jlcpcb.com/capabilities/pcb-capabilities
   *
   * The per-order and area rates are fitted to JLCPCB's "Min via hole
   * size/diameter" line on 2026-11-12: 70x70mm FR4, 5 and 100 boards.
   * The 0.25, 0.2 and 0.15mm options quoted $16.95/$24.65,
   * $17.15/$28.70 and $34.30/$57.40, respectively.
   * https://cart.jlcpcb.com/quote
   */
  rigidViaDrilling: {
    widePadExemptionFromHoleMm: 0.2,
    // Select the largest quoted drill option that can make the hole.
    rates: [
      { minHoleMm: 0.25, perOrder: 16.54, perM2: 16.55 },
      { minHoleMm: 0.2, perOrder: 16.54, perM2: 24.82 },
    ],
    smallestDrillRate: { perOrder: 33.08, perM2: 49.64 },
  },
  /** published: flex prototype orders, for holes below these diameters */
  verySmallVia: {
    price: 16.29,
    multilayerFromLayers: 4,
    holeBelowMm: { upTo2Layers: 0.15, multilayer: 0.2 },
  },
  /** published: rigid boards, per piece, by the shorter side */
  deburring: {
    sideBelowMm: 30,
    pricePerPiece: 0.02,
    tinySideBelowMm: 15,
    tinyPricePerPiece: 0.05,
  },
  /** published: a fraction of the board price for fine traces */
  fineTrace: {
    /** 3.0-3.5mil on rigid boards of 4 layers and up */
    rigidFromLayers: 4,
    rigidTraceBelowMm: 0.0895,
    rigidFraction4To8Layers: 0.2,
    rigidManyLayersFrom: 10,
    rigidFractionManyLayers: 0.3,
    /** 2-3mil on flex boards */
    flexTraceBelowMm: 0.0765,
    flexFraction: 0.2,
  },
  /** published thresholds whose prices JLCPCB shows only as images */
  unpricedThresholds: {
    holesPerM2: 150_000,
    boardAreaMm2: 65_000,
  },
}

/** published: what JLCPCB can make, used for warnings only */
export const capabilityLimits = {
  minViaHoleMm: { rigid: 0.1, flexUpTo2Layers: 0.1, flexMultilayer: 0.15 },
  flexMultilayerFromLayers: 4,
  rigidFineTraceMaxLayers: 2,
  /** 1-2 layer rigid boards */
  minTraceMmRigidUpTo2Layers: 0.0995,
  /** flex traces below this need 0.33oz copper */
  flexThinCopperTraceBelowMm: 0.089,
}

export const assemblyPrices = {
  /** quoted; the help page lists 8.18 / 1.53 / 3.07 / 0.0016, about 0.7% lower */
  economic: {
    setup: 8.24,
    stencil: 1.55,
    /** per unique extended part; basic and preferred parts are free */
    feederLoadingPerExtendedPart: 3.09,
    smtPerJoint: 0.0017,
    /** "Yes (for Economic)" is the order form default */
    nitrogenReflow: 0.91,
    /**
     * published (jlcpcb.com/capabilities/pcb-assembly-capabilities): what
     * Economic PCBA is offered for. Anything outside needs Standard PCBA.
     */
    layerCounts: [2, 4, 6],
    minThicknessMm: 0.8,
    maxThicknessMm: 1.6,
    maxAssembledQuantity: 50,
    smallestPackage: "0402",
    /** Chip packages smaller than the smallest Economic PCBA places */
    unsupportedPackagePattern: /^(0201|01005|008004)\b/,
  },
  /** published */
  standard: {
    setupSingleSide: 25.56,
    setupDoubleSide: 51.12,
    stencilSingleSide: 8.21,
    stencilDoubleSide: 16.42,
    /** per unique part, basic and extended alike */
    feederLoadingPerPart: 1.53,
    smtPerJoint: 0.0016,
    packagingBase: 0.5,
    packagingPerCm2: 0.00003,
    /** flex boards are assembled on fixtures */
    flexFixturePrice: 24.63,
    flexFixtureTiers: [
      { maxBoards: 29, fixtures: 2 },
      { maxBoards: 99, fixtures: 3 },
      { maxBoards: 199, fixtures: 5 },
      { maxBoards: 349, fixtures: 10 },
      { maxBoards: 499, fixtures: 15 },
      { maxBoards: Number.POSITIVE_INFINITY, fixtures: 20 },
    ],
    xrayPerPieceTiers: [
      { maxPieces: 10, pricePerPiece: 1.64 },
      { maxPieces: 50, pricePerPiece: 0.82 },
      { maxPieces: 200, pricePerPiece: 0.49 },
      { maxPieces: 500, pricePerPiece: 0.33 },
      { maxPieces: 1000, pricePerPiece: 0.25 },
      { maxPieces: 3000, pricePerPiece: 0.16 },
      { maxPieces: Number.POSITIVE_INFINITY, pricePerPiece: 0.082 },
    ],
    /** Packages whose joints are hidden under the part */
    xrayPackagePattern: /BGA|LGA|QFN|CSP/i,
  },
  /** quoted: parts soldered by hand */
  throughHolePerJoint: 0.0165,
  handSolderingLaborPerOrder: 3.61,
  /** published */
  confirmPartsPlacement: 0.45,
}

/**
 * Spares for extended parts when the part source does not report JLCPCB's
 * own spare and minimum quantities, which jlcsearch does not today. Fitted
 * to the quoted BOM.
 */
export const estimatedPartBilling = {
  cheapUnitPriceBelow: 0.03,
  cheapSpareQuantity: 6,
  cheapMinimumQuantity: 20,
  midUnitPriceBelow: 0.2,
  midSpareQuantity: 4,
  range: { lowFraction: 0.9, highFraction: 1.1 },
}

/**
 * What JLCPCB's checkout adds to the merchandise total for delivery to the US
 * with duties paid (DDP).
 */
export const landedCostPrices = {
  /**
   * historical calibration: import duties and taxes were 35% of the merchandise total
   * (after discounts), to the cent on orders Y45, Y63 and Y98. JLCPCB's cart
   * labels it "Value-Added Tax". This is not a universal or current tariff.
   * Classification, destination, date and checkout can change the charge.
   */
  importTaxRate: 0.35,
  /**
   * calibrated: sales tax is charged on the merchandise total only; it is the
   * same whichever carrier is chosen, so shipping is not in its base. The rate
   * belongs to the delivery address; this is the rate on Y45, Y63 and Y98.
   */
  defaultSalesTaxRate: 0.08625,
  carriers: {
    dhl: {
      service: "DHL Express (DDP)",
      /** quoted: Y63 and Y98. Y45 (September 2026) had none. */
      disbursementFee: 7.52,
      /** heuristic: the UPS line scaled by the one DHL/UPS pair (39.58/64.68) */
      shippingBase: 4.23,
      shippingPerKg: 36.52,
    },
    ups: {
      service: "UPS Express Saver (DDP)",
      /** quoted: one cart */
      disbursementFee: 4.44,
      /** heuristic: line through two quotes, 0.33kg $26.60 and 0.968kg $64.68 */
      shippingBase: 6.91,
      shippingPerKg: 59.68,
    },
  },
  estimatedShippingRange: { lowFraction: 0.7, highFraction: 1.4 },
  /**
   * Physical mass and packing assumptions, NOT a fit to a single checkout.
   * FR4 density: https://jlcpcb.com/blog/aluminum-pcbs-vs-traditional-fr4-thermal-analysis
   * Copper thickness: https://jlcpcb.com/help/article/jlcpcb-copper-weight
   * Full copper coverage is a conservative mass allowance; layout coverage is unknown.
   * Packing and component allowances are heuristics, not supplier specifications.
   * Billable weight is max(gross, dimensional), not just PCB mass:
   * https://cart.jlcpcb.com/quote
   * https://dct.dhl.com/help (cm3 / 5000 = kg).
   */
  weight: {
    fr4GramsPerCm3: 1.85,
    flexGramsPerCm3: 1.42, // heuristic polyimide; adhesive/stiffeners unknown
    copperGramsPerCm3: 8.96,
    outerCopperMm: 0.035,
    innerCopperMm: 0.0175,
    componentGramsPerCm2: 0.3, // heuristic; no component masses in the BOM
    barePackagingKg: 0.15,
    assemblyPackagingKg: 0.35,
    assembledPackingHeightMm: 20, // heuristic separation/protection per board
    packingAreaFactor: 1.5, // heuristic allowance for voids and protection
    volumetricDivisorCm3PerKg: 5000,
  },
  /** No bulk tariff table is available; never describe extrapolation as quoted. */
  shippingCalibrationKg: { low: 0.33, high: 0.968 },
  extrapolatedShippingRange: { lowFraction: 0.5, highFraction: 2 },
  /** Sensitivity bounds, not a guarantee or a statutory tariff range. */
  estimatedTaxRange: { lowFraction: 0.5, highFraction: 1.5 },
}

/** How fabrication files are read */
export const fabricationFileRules = {
  /** Plated holes up to this size are vias; component leads need more. */
  maxViaHoleMm: 0.45,
  /** A via's pad is the round flash within this distance of its hole */
  viaPadPositionToleranceMm: 0.002,
}

/**
 * Part lookups run a few at a time; jlcsearch answers most bursts in under a
 * second. Its database sometimes reports overload (HTTP 500, "too many
 * resources consumed within a 10 second window") whatever the concurrency, so
 * overload answers are retried in short, growing steps that together span
 * about 10 seconds, instead of long waits.
 */
export const lookupRetry = {
  concurrentLookups: 8,
  attempts: 7,
  delayMsPerAttempt: 500,
}
