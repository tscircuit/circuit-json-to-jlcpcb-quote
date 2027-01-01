import { expect, test } from "bun:test"
import { strToU8, zipSync } from "fflate"
import { quoteFabricationFiles, type JlcpcbQuote } from "lib/index"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { readDroppedFiles } from "site/read-dropped-files"

const gerber = (width: number, path: string) =>
  `%FSLAX46Y46*%\n%MOMM*%\n%ADD10C,${width}*%\nD10*\n${path}\nM02*\n`

const trace = (width: number) =>
  gerber(width, "X1000000Y1000000D02*\nX20000000Y1000000D01*")

const outerLayers = {
  "board.gko": gerber(
    0.1,
    "X0Y0D02*\nX80000000Y0D01*\nX80000000Y60000000D01*\nX0Y60000000D01*\nX0Y0D01*",
  ),
  "board.gtl": trace(0.3),
  "board.gbl": trace(0.3),
}

const drop = (files: Record<string, string>, zip = false) => {
  const entries = Object.entries(files).map(
    ([path, text]) => [path, strToU8(text)] as const,
  )
  return readDroppedFiles(
    zip
      ? [{ path: "export.zip", bytes: zipSync(Object.fromEntries(entries)) }]
      : entries.map(([path, bytes]) => ({ path, bytes })),
  )
}

const runCli = async (files: Record<string, string>) => {
  const directory = await mkdtemp(join(tmpdir(), "quote-gerbers-"))
  try {
    for (const [name, text] of Object.entries(files)) {
      const path = join(directory, name)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, text)
    }
    return spawnSync(
      process.execPath,
      [
        join(import.meta.dir, "../scripts/quote-fabrication-files.ts"),
        directory,
        "--assembly",
        "none",
        "--json",
      ],
      { encoding: "utf8" },
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

test("the folder CLI and quote page keep numbered inner copper layers", async () => {
  const files = {
    ...outerLayers,
    "board.G1": trace(0.12),
    "board.g2": trace(0.18),
  }
  const dropped = drop(files)
  if (dropped.kind !== "fabrication_files") throw new Error("Expected Gerbers")
  const page = await quoteFabricationFiles({
    files: dropped.files,
    options: { assembly: "none" },
  })
  expect(page.features.numLayers).toBe(4)
  expect(page.features.minTraceWidthMm).toBe(0.12)
  const result = await runCli(files)
  expect(result.status).toBe(0)
  const cli: JlcpcbQuote = JSON.parse(result.stdout)
  expect(cli.features.numLayers).toBe(4)
  expect(cli.features.minTraceWidthMm).toBe(0.12)
  expect(cli.fabricationTotal).toBe(page.fabricationTotal)
})

test("metadata and identical copies do not turn a two-layer export into a multilayer board", async () => {
  const files = {
    ...outerLayers,
    "__MACOSX/gerber/._board.gtl": "resource fork",
    "export/__MACOSX/extra.gtl": "metadata",
    "gerber/._board.gbl": "resource fork",
    "copy/BOARD.GTL": outerLayers["board.gtl"],
  }
  for (const zip of [true, false]) {
    const input = drop(files, zip)
    if (input.kind !== "fabrication_files") throw new Error("Expected Gerbers")
    expect(input.files).toEqual(outerLayers)
  }
  const result = await runCli(files)
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout).features.numLayers).toBe(2)
})

const expectRejectedByAllReaders = async (
  files: Record<string, string>,
  reason: RegExp,
) => {
  for (const zip of [true, false]) {
    expect(() => drop(files, zip)).toThrow(reason)
  }
  const result = await runCli(files)
  expect(result.status).not.toBe(0)
  expect(result.stderr).toMatch(reason)
  expect(result.stdout).toBe("")
}

test("conflicting files in separate directories cannot overwrite another board's copper", async () => {
  await expectRejectedByAllReaders(
    { ...outerLayers, "revision/board.gtl": trace(0.12) },
    /conflicting.*board\.gtl/i,
  )
})

test("empty copper files cannot silently change the quoted layer count", async () => {
  await expectRejectedByAllReaders(
    { ...outerLayers, "board.G1": "", "board.G2": "" },
    /empty copper.*board\.G[12]/i,
  )
  await expectRejectedByAllReaders(
    {
      ...outerLayers,
      "In1_Cu.gbr": "\uFEFF \r\n\t",
      "In2_Cu.gbr": trace(0.18),
    },
    /empty copper.*In1_Cu\.gbr/i,
  )
  await expectRejectedByAllReaders(
    { ...outerLayers, "board.gbl": "" },
    /empty copper.*board\.gbl/i,
  )
})

test("a zero-byte BOM in a ZIP still conflicts with a different copy", async () => {
  await expectRejectedByAllReaders(
    {
      ...outerLayers,
      "old/bom.csv": "",
      "new/BOM.csv": "Comment,Designator\n10k,R1\n",
    },
    /conflicting.*bom\.csv/i,
  )
})

test("a Gerber with no drawn features still represents a layer", async () => {
  const blank = "%FSLAX46Y46*%\n%MOMM*%\nM02*\n"
  const files = {
    ...outerLayers,
    "board.G1": blank,
    "board.G2": blank,
    "empty.drl": "",
  }
  for (const zip of [true, false]) {
    expect(drop(files, zip)).toMatchObject({ kind: "fabrication_files", files })
  }
  const result = await runCli(files)
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout).features.numLayers).toBe(4)
})
