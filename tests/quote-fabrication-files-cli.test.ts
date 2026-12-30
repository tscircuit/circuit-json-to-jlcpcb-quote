import { expect, test } from "bun:test"
import { quoteFabricationFiles, type JlcpcbQuote } from "lib/index"
import { execFileSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readDroppedFiles } from "site/read-dropped-files"

const gerber = (width: number, path: string) =>
  `%FSLAX46Y46*%\n%MOMM*%\n%ADD10C,${width}*%\nD10*\n${path}\nM02*\n`

const trace = (width: number) =>
  gerber(width, "X1000000Y1000000D02*\nX20000000Y1000000D01*")

test("the folder CLI and quote page keep numbered inner copper layers", async () => {
  const files = {
    "board.gko": gerber(
      0.1,
      "X0Y0D02*\nX80000000Y0D01*\nX80000000Y60000000D01*\nX0Y60000000D01*\nX0Y0D01*",
    ),
    "board.gtl": trace(0.3),
    "board.G1": trace(0.12),
    "board.g2": trace(0.18),
    "board.gbl": trace(0.3),
  }
  const dropped = readDroppedFiles(
    Object.entries(files).map(([path, text]) => ({
      path,
      bytes: new TextEncoder().encode(text),
    })),
  )
  if (dropped.kind !== "fabrication_files") throw new Error("Expected Gerbers")
  const page = await quoteFabricationFiles({
    files: dropped.files,
    options: { assembly: "none" },
  })
  expect(page.features.numLayers).toBe(4)
  expect(page.features.minTraceWidthMm).toBe(0.12)

  const directory = await mkdtemp(join(tmpdir(), "quote-gerbers-"))
  try {
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(directory, name), text)
    }
    const json = execFileSync(process.execPath, [
      join(import.meta.dir, "../scripts/quote-fabrication-files.ts"),
      directory,
      "--assembly",
      "none",
      "--json",
    ])
    const cli: JlcpcbQuote = JSON.parse(json.toString())
    expect(cli.features.numLayers).toBe(4)
    expect(cli.features.minTraceWidthMm).toBe(0.12)
    expect(cli.fabricationTotal).toBe(page.fabricationTotal)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
