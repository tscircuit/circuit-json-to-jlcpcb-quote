import type { FabricationFiles } from "../types"
import { fabricationFilePatterns } from "./find-fabrication-files"

const fabricationExtension = /\.(gbr|g[tb][lpso]|gko|gm1|g\d+|drl|xln|csv)$/i

export const isExportMetadata = (path: string) => {
  const parts = path.split(/[\\/]/)
  return parts.includes("__MACOSX") || parts.at(-1)!.startsWith(".")
}

export const isFabricationFile = (path: string) =>
  fabricationExtension.test(path) && !isExportMetadata(path)

// The quote format has no directories and layer patterns ignore case.
// Don't let traversal order decide which revision gets priced.
export const createFabricationBundle = () => {
  const files: FabricationFiles = {}
  const names = new Map<string, string>()
  const addFile = (name: string, content: string) => {
    if (fabricationFilePatterns.copper.test(name) && !content.trim()) {
      throw new Error(
        `Empty copper file ${name}. Re-export the board before quoting.`,
      )
    }
    const key = name.toLowerCase()
    const previous = names.get(key)
    if (previous !== undefined) {
      if (files[previous] !== content) {
        throw new Error(
          `Conflicting fabrication files named ${name}. Supply one board export at a time.`,
        )
      }
      return
    }
    names.set(key, name)
    files[name] = content
  }
  return { files, addFile }
}
