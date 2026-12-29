import { fabricationFileRules } from "../jlcpcb-price-table"
import type { ViaSize } from "../types"
import {
  type FabricationFile,
  fabricationFilePatterns,
} from "./find-fabrication-files"
import { type DrillHit, parseExcellonDrill } from "./parse-excellon-drill"
import { type GerberSummary, summarizeGerber } from "./summarize-gerber"

export interface CopperLayer {
  layerNumber: number
  summary: GerberSummary
}

type LayerSpan = readonly [startLayer: number, endLayer: number]

const COPPER_LAYER_FUNCTION = /TF\.FileFunction,Copper,L(\d+)\b/i
const TOP_COPPER_NAME = /(?:^|[-_.])F[._]Cu(?:\.gbr)?$|\.gtl$/i
const BOTTOM_COPPER_NAME = /(?:^|[-_.])B[._]Cu(?:\.gbr)?$|\.gbl$/i
const INNER_COPPER_NAME = /(?:^|[-_.])In(\d+)[._]Cu(?:\.gbr)?$|\.g(\d+)$/i
const PLATED_SPAN_HEADER =
  /TF\.FileFunction,Plated,(\d+),(\d+)(?:,|[*%\r\n]|$)/i
const NUMERIC_SPAN_NAME = /(?:^|[-_.])L(\d+)-L(\d+)(?=\.[^.]+$)/i
const NAMED_SPAN_NAME =
  /(?:^|[-_])(F[._]Cu|B[._]Cu|In\d+[._]Cu)-(F[._]Cu|B[._]Cu|In\d+[._]Cu)(?=\.[^.]+$)/i

const getCopperSortRank = (fileName: string): readonly [number, number] => {
  if (TOP_COPPER_NAME.test(fileName)) return [0, 0] as const
  if (BOTTOM_COPPER_NAME.test(fileName)) return [2, 0] as const
  const innerMatch = fileName.match(INNER_COPPER_NAME)
  const innerIndex = Number(innerMatch?.[1] ?? innerMatch?.[2])
  if (Number.isFinite(innerIndex) && innerIndex > 0) {
    return [1, innerIndex] as const
  }
  return [1, Number.POSITIVE_INFINITY] as const
}

/**
 * Summarize every copper Gerber in physical stack order (L1 = top .. LN = bottom).
 * Explicit X2 `TF.FileFunction,Copper,L<n>` headers take precedence over filenames.
 */
export const summarizeCopperLayers = (
  copperFiles: readonly FabricationFile[],
): CopperLayer[] => {
  const prepared = copperFiles.map((file, originalIndex) => {
    const headerMatch = file.content.match(COPPER_LAYER_FUNCTION)
    const explicitLayer = headerMatch?.[1] ? Number(headerMatch[1]) : null
    const [group, innerOrder] = getCopperSortRank(file.fileName)
    return {
      explicitLayer,
      group,
      innerOrder,
      originalIndex,
      summary: summarizeGerber(file.content),
    }
  })

  prepared.sort((a, b) => {
    if (a.explicitLayer !== null && b.explicitLayer !== null) {
      return a.explicitLayer - b.explicitLayer
    }
    return (
      a.group - b.group ||
      a.innerOrder - b.innerOrder ||
      a.originalIndex - b.originalIndex
    )
  })

  return prepared.map((layer, stackIndex) => ({
    layerNumber: layer.explicitLayer ?? stackIndex + 1,
    summary: layer.summary,
  }))
}

const parseNamedCopperLayer = (name: string, numLayers: number): number => {
  if (/^F[._]Cu$/i.test(name)) return 1
  if (/^B[._]Cu$/i.test(name)) return Math.max(numLayers, 2)
  const innerMatch = name.match(/^In(\d+)[._]Cu$/i)
  return Number(innerMatch?.[1] ?? 0) + 1
}

const toLayerSpan = (first: number, second: number): LayerSpan =>
  first <= second ? [first, second] : [second, first]

const getDrillLayerSpan = (
  drillFile: FabricationFile,
  numLayers: number,
): LayerSpan | null => {
  const headerMatch = drillFile.content.match(PLATED_SPAN_HEADER)
  if (headerMatch?.[1] && headerMatch[2]) {
    return toLayerSpan(Number(headerMatch[1]), Number(headerMatch[2]))
  }
  const numericNameMatch = drillFile.fileName.match(NUMERIC_SPAN_NAME)
  if (numericNameMatch?.[1] && numericNameMatch[2]) {
    return toLayerSpan(Number(numericNameMatch[1]), Number(numericNameMatch[2]))
  }
  const namedMatch = drillFile.fileName.match(NAMED_SPAN_NAME)
  if (namedMatch?.[1] && namedMatch[2]) {
    return toLayerSpan(
      parseNamedCopperLayer(namedMatch[1], numLayers),
      parseNamedCopperLayer(namedMatch[2], numLayers),
    )
  }
  return null
}

const findViaPadDiameterMm = (
  viaHit: DrillHit,
  copperLayers: readonly CopperLayer[],
  span: LayerSpan | null,
): number | undefined => {
  const candidateLayers = span
    ? copperLayers.filter(
        (layer) => layer.layerNumber >= span[0] && layer.layerNumber <= span[1],
      )
    : copperLayers

  let bestAtOrAboveHole: number | undefined
  let bestAnyPositive: number | undefined

  for (const layer of candidateLayers) {
    for (const flash of layer.summary.flashes) {
      if (flash.diameterMm === null || flash.diameterMm <= 0) continue
      const distance = Math.hypot(flash.x - viaHit.x, flash.y - viaHit.y)
      if (distance > fabricationFileRules.viaPadPositionToleranceMm) continue
      if (flash.diameterMm >= viaHit.diameterMm) {
        bestAtOrAboveHole =
          bestAtOrAboveHole === undefined
            ? flash.diameterMm
            : Math.min(bestAtOrAboveHole, flash.diameterMm)
      } else {
        bestAnyPositive =
          bestAnyPositive === undefined
            ? flash.diameterMm
            : Math.min(bestAnyPositive, flash.diameterMm)
      }
    }
  }

  return bestAtOrAboveHole ?? bestAnyPositive
}

/**
 * Distinct drill/pad pairs across plated drill files, ordered by hole size and
 * then pad size. Each drill file's spanned copper layers are searched (all
 * copper layers when unscoped), using the smallest concentric round pad flash
 * so a larger BGA land or off-span pad does not mask a tighter via barrel pad.
 */
export const getViaSizes = ({
  drillFiles,
  copperLayers,
}: {
  drillFiles: readonly FabricationFile[]
  copperLayers: readonly CopperLayer[]
}): ViaSize[] => {
  const numLayers = copperLayers.reduce(
    (max, layer) => Math.max(max, layer.layerNumber),
    copperLayers.length,
  )
  const viaSizes = new Map<string, ViaSize>()

  for (const drillFile of drillFiles) {
    const isNonPlated =
      fabricationFilePatterns.nonPlatedDrillName.test(drillFile.fileName) ||
      fabricationFilePatterns.nonPlatedDrillContent.test(drillFile.content)
    if (isNonPlated) continue

    const span = getDrillLayerSpan(drillFile, numLayers)
    for (const hit of parseExcellonDrill(drillFile.content)) {
      if (hit.diameterMm > fabricationFileRules.maxViaHoleMm) continue
      const padDiameterMm = findViaPadDiameterMm(hit, copperLayers, span)
      if (!padDiameterMm) {
        const spanDescription = span
          ? `copper layers L${span[0]}-L${span[1]}`
          : "any copper layer"
        throw new Error(
          `No round pad on ${spanDescription} for the ${hit.diameterMm}mm via at (${hit.x}, ${hit.y})`,
        )
      }
      const holeDiameterMm = hit.diameterMm
      viaSizes.set(`${holeDiameterMm}/${padDiameterMm}`, {
        holeDiameterMm,
        padDiameterMm,
      })
    }
  }

  return [...viaSizes.values()].sort(
    (a, b) =>
      a.holeDiameterMm - b.holeDiameterMm || a.padDiameterMm - b.padDiameterMm,
  )
}
