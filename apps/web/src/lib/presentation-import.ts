import { z } from "zod"
import type { Slide } from "@/components/services/presentations/canvas/vim-slides.types"
import { normalizeSlides } from "@/components/services/presentations/canvas/vim-slides.types"
import { presentationExportFileName } from "@/lib/presentation-export"

export interface ImportedPresentationData {
  title: string
  slides: Slide[]
}

/**
 * One entry per import source. The import menu renders this registry; new
 * sources are added here, not as new UI branches.
 */
export interface ImportSource {
  id: string
  label: string
  description: string
  /**
   * Runs the source and resolves the imported presentation, or null when the
   * user cancelled. Throws an Error with a user-facing message on failure.
   */
  run: () => Promise<ImportedPresentationData | null>
}

// Mirrors the slide schemas accepted by the API (apps/api/src/routes/
// presentations.ts) plus the editor's optional image height.
const ImportedTextBoxSchema = z.object({
  id: z.string(),
  x: z.number(),
  y: z.number(),
  text: z.string(),
  fontSize: z.number(),
  color: z.string(),
  zIndex: z.number(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
})
const ImportedImageBoxSchema = z.object({
  id: z.string(),
  x: z.number(),
  y: z.number(),
  src: z.string(),
  width: z.number().positive(),
  size: z.number().min(1).max(500).default(100),
  alt: z.string().optional(),
  height: z.number().optional(),
  zIndex: z.number(),
})
const ImportedBoxSchema = z.union([
  ImportedImageBoxSchema,
  ImportedTextBoxSchema,
])
// The file holds the exact JSON structure of the database `slides` column:
// a non-empty array of slides.
const ImportedSlidesSchema = z
  .array(
    z.object({
      id: z.string(),
      boxes: z.array(ImportedBoxSchema),
      background: z.string().optional(),
    }),
  )
  .min(1, "Presentation file contains no slides")

function pickJsonFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".json,application/json"
    let settled = false
    const settle = (file: File | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener("change", () => {
      settle(input.files?.[0] ?? null)
    })
    input.addEventListener("cancel", () => settle(null))
    document.body.appendChild(input)
    input.click()
  })
}

/** Validates a Vim Slides JSON export and returns its normalized slides. */
export async function parseSlidesFile(file: File): Promise<Slide[]> {
  let text: string
  try {
    text = await file.text()
  } catch {
    throw new Error(`Could not read "${file.name}".`)
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("Invalid file: content is not valid JSON.")
  }
  const parsed = ImportedSlidesSchema.safeParse(data)
  if (!parsed.success) {
    throw new Error(
      "This file is not a Vim Slides presentation (expected the slides JSON written by :export raw).",
    )
  }
  return normalizeSlides(parsed.data as Slide[])
}

function titleFromFileName(fileName: string): string {
  return presentationExportFileName(fileName.replace(/\.json$/i, ""))
}

const localFileImportSource: ImportSource = {
  id: "local-json",
  label: "Import local Vim Slides presentation",
  description: "Choose a .json file saved with :export raw",
  run: async () => {
    const file = await pickJsonFile()
    if (!file) return null
    return {
      title: titleFromFileName(file.name),
      slides: await parseSlidesFile(file),
    }
  },
}

export const IMPORT_SOURCES: ImportSource[] = [localFileImportSource]
