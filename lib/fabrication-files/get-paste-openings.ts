export interface PasteOpening {
  x: number
  y: number
}

const COORDINATE_FORMAT = /^FSLAX\d(\d)Y\d(\d)/
const LAYER_POLARITY = /^LP([CD])$/
const APERTURE_DEFINITION = /^ADD\d+/
const APERTURE_SELECTION = /^(?:G54)?D\d{2,}$/
const OPERATION =
  /^(?:G0?[123])?(?:X([+-]?\d+))?(?:Y([+-]?\d+))?(?:I[+-]?\d+)?(?:J[+-]?\d+)?(?:D0?([123]))?$/
const MM_PER_INCH = 25.4

/**
 * Extract dark-polarity stencil openings from a solder-paste Gerber file.
 * Supports both D03 aperture flashes and filled G36/G37 regions (such as
 * polygon, rounded-rect, and chamfered paste apertures), ignoring LPC cutouts.
 */
export const getPasteOpeningsFromGerber = (
  gerberText: string,
): PasteOpening[] => {
  const openings: PasteOpening[] = []
  let unitsPerX = 1e6
  let unitsPerY = 1e6
  let mmPerUnit = 1
  let isDarkPolarity = true
  let isInsideRegion = false
  let hasRegionDraw = false
  let regionMinX = Number.POSITIVE_INFINITY
  let regionMaxX = Number.NEGATIVE_INFINITY
  let regionMinY = Number.POSITIVE_INFINITY
  let regionMaxY = Number.NEGATIVE_INFINITY
  let operationCode = ""
  let x = 0
  let y = 0

  const includeRegionPoint = (pointX: number, pointY: number) => {
    regionMinX = Math.min(regionMinX, pointX)
    regionMaxX = Math.max(regionMaxX, pointX)
    regionMinY = Math.min(regionMinY, pointY)
    regionMaxY = Math.max(regionMaxY, pointY)
    hasRegionDraw = true
  }

  for (const rawCommand of gerberText.split(/[*\n]/)) {
    const command = rawCommand.replace(/%/g, "").trim()
    if (!command || command.startsWith("G04")) continue

    const coordinateFormat = command.match(COORDINATE_FORMAT)
    if (coordinateFormat) {
      unitsPerX = 10 ** Number(coordinateFormat[1])
      unitsPerY = 10 ** Number(coordinateFormat[2])
      continue
    }
    if (/^MOIN$/i.test(command)) {
      mmPerUnit = MM_PER_INCH
      continue
    }
    if (/^MOMM$/i.test(command)) {
      mmPerUnit = 1
      continue
    }

    const polarity = command.match(LAYER_POLARITY)
    if (polarity) {
      isDarkPolarity = polarity[1] === "D"
      continue
    }
    if (command === "G36") {
      isInsideRegion = true
      hasRegionDraw = false
      regionMinX = Number.POSITIVE_INFINITY
      regionMaxX = Number.NEGATIVE_INFINITY
      regionMinY = Number.POSITIVE_INFINITY
      regionMaxY = Number.NEGATIVE_INFINITY
      continue
    }
    if (command === "G37") {
      if (isInsideRegion && isDarkPolarity && hasRegionDraw) {
        openings.push({
          x: (regionMinX + regionMaxX) / 2,
          y: (regionMinY + regionMaxY) / 2,
        })
      }
      isInsideRegion = false
      hasRegionDraw = false
      continue
    }

    if (APERTURE_DEFINITION.test(command) || APERTURE_SELECTION.test(command)) {
      continue
    }

    const operation = command.match(OPERATION)
    if (!operation) continue
    const [, xText, yText, operationText] = operation
    if (xText === undefined && yText === undefined && !operationText) continue

    const nextX =
      xText === undefined ? x : (Number(xText) / unitsPerX) * mmPerUnit
    const nextY =
      yText === undefined ? y : (Number(yText) / unitsPerY) * mmPerUnit
    if (operationText) operationCode = operationText

    if (operationCode === "3" && !isInsideRegion && isDarkPolarity) {
      openings.push({ x: nextX, y: nextY })
    } else if (operationCode === "1" && isInsideRegion) {
      includeRegionPoint(x, y)
      includeRegionPoint(nextX, nextY)
    }

    x = nextX
    y = nextY
  }

  return openings
}
