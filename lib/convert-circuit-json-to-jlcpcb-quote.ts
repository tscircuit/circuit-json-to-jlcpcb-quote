import { convertCircuitJsonToFabricationFiles } from "./convert-circuit-json-to-fabrication-files"
import {
  type BoardOrderForm,
  quoteFabricationFiles,
} from "./quote-fabrication-files"
import type { CircuitJson, JlcpcbQuote, JlcpcbQuoteOptions } from "./types"

/** Thickness and material are order-form choices, not part of the files. */
const getBoardOrderForm = (circuitJson: CircuitJson): BoardOrderForm => {
  const boards = circuitJson.filter((element) => element.type === "pcb_board")
  const [pcbBoard] = boards
  if (!pcbBoard) throw new Error("Circuit JSON has no pcb_board")
  // A panel may contain distinct designs, but its fabrication order has
  // one material, one thickness and one copper layer count.
  if (
    boards.some(
      (board) =>
        board.material !== pcbBoard.material ||
        board.thickness !== pcbBoard.thickness ||
        board.num_layers !== pcbBoard.num_layers,
    )
  ) {
    throw new Error(
      "Boards with different materials, thicknesses or layer counts cannot share one fabrication order. Quote them separately.",
    )
  }
  if (pcbBoard.material !== "fr4" && pcbBoard.material !== "flex") {
    throw new Error(`No JLCPCB price for "${pcbBoard.material}" boards`)
  }
  return { material: pcbBoard.material, thicknessMm: pcbBoard.thickness }
}

/**
 * Estimate what JLCPCB will charge to fabricate (and optionally assemble) a
 * board: bare PCBs, the charges their engineers add after review, assembly
 * fees and parts. The grand total also includes US freight, duties and taxes.
 *
 * The Circuit JSON is first turned into the fabrication files JLCPCB would
 * receive, and the quote is computed from those files, the way JLCPCB quotes.
 */
export const convertCircuitJsonToJlcpcbQuote = async (
  order: { circuitJson: CircuitJson } & JlcpcbQuoteOptions,
): Promise<JlcpcbQuote> => {
  const { circuitJson, ...options } = order
  const board = getBoardOrderForm(circuitJson)
  return quoteFabricationFiles({
    files: await convertCircuitJsonToFabricationFiles(circuitJson),
    options,
    board,
  })
}
