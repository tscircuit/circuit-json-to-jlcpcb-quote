import { unzipSync } from "fflate"
import {
  createFabricationBundle,
  isExportMetadata,
  isFabricationFile,
} from "../lib/fabrication-files/collect-fabrication-files"
import {
  type CircuitJson,
  type FabricationFiles,
  parseCircuitJson,
} from "../lib/index"

/** A file the user dropped, or one unpacked from a dropped zip */
export interface DroppedFile {
  /** Path as dropped or as stored in the zip, e.g. "gerber/F_Cu.gbr" */
  path: string
  bytes: Uint8Array
}

export type QuoteInput =
  | { kind: "circuit_json"; circuitJson: CircuitJson; sourceName: string }
  | { kind: "fabrication_files"; files: FabricationFiles; sourceName: string }

const CIRCUIT_JSON_FILE = /\.json$/i
const ZIP_FILE = /\.zip$/i

const getFileName = (path: string) => path.split(/[\\/]/).pop() ?? path

/** Replace each zip with the files inside it; macOS metadata is dropped. */
const unpackZips = (droppedFiles: DroppedFile[]): DroppedFile[] =>
  droppedFiles.flatMap((droppedFile) => {
    if (!ZIP_FILE.test(droppedFile.path)) return [droppedFile]
    // Keep empty fabrication entries for the same layer and duplicate checks
    // as loose files. Empty JSON placeholders are not quote inputs.
    return Object.entries(unzipSync(droppedFile.bytes))
      .filter(
        ([path, bytes]) =>
          isFabricationFile(path) ||
          (bytes.length > 0 &&
            CIRCUIT_JSON_FILE.test(path) &&
            !isExportMetadata(path)),
      )
      .map(([path, bytes]) => ({ path, bytes }))
  })

/**
 * Decide what was dropped: a fabrication bundle (Gerbers, drills, BOM and
 * pick-and-place CSVs, loose or zipped) or a Circuit JSON file. A bundle wins
 * when both are present, since it is what JLCPCB receives.
 */
export const readDroppedFiles = (droppedFiles: DroppedFile[]): QuoteInput => {
  const unpackedFiles = unpackZips(droppedFiles)
  const decoder = new TextDecoder()
  const sourceName = droppedFiles
    .map((file) => getFileName(file.path))
    .join(", ")

  const { files, addFile } = createFabricationBundle()
  for (const file of unpackedFiles) {
    if (!isFabricationFile(file.path)) continue
    addFile(getFileName(file.path), decoder.decode(file.bytes))
  }
  if (Object.keys(files).length > 0) {
    return { kind: "fabrication_files", files, sourceName }
  }

  const circuitJsonFile = unpackedFiles.find((file) =>
    CIRCUIT_JSON_FILE.test(file.path),
  )
  if (circuitJsonFile) {
    return {
      kind: "circuit_json",
      circuitJson: parseCircuitJson(
        JSON.parse(decoder.decode(circuitJsonFile.bytes)),
      ),
      sourceName,
    }
  }
  throw new Error(
    "Drop a fabrication zip, Gerber and drill files with bom.csv and pick_and_place.csv, or a Circuit JSON file",
  )
}
