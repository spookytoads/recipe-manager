import type { PDFFont, PDFPage, RGB } from 'pdf-lib'
import type { Recipe } from '../types'
import { NUTRITION_FIELDS } from '../types'
import { formatMeasure, formatQuantity, proteinLabel, sourceLabel } from './util'

export type ExportResult = 'shared' | 'downloaded' | 'error'

/** Group ingredients by their optional component group (e.g. "Sauce"), preserving order. */
function groupIngredients(recipe: Recipe): { group: string | null; items: Recipe['ingredients'] }[] {
  const order: (string | null)[] = []
  const map = new Map<string | null, Recipe['ingredients']>()
  for (const ing of recipe.ingredients) {
    const g = (ing as { group?: string }).group?.trim() || null
    if (!map.has(g)) {
      map.set(g, [])
      order.push(g)
    }
    map.get(g)!.push(ing)
  }
  return order.map((g) => ({ group: g, items: map.get(g)! }))
}

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'recipe'

/**
 * Build a real, text-selectable PDF of the recipe with pdf-lib and lay it out by
 * hand (page size US Letter). Returns the PDF bytes.
 *
 * We generate the file ourselves rather than using window.print(): iOS
 * home-screen PWAs (standalone mode) do not implement window.print() at all —
 * it silently does nothing — which is why "Export PDF" appeared dead on iPhone.
 */
async function buildPdf(recipe: Recipe): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')

  const col = {
    title: rgb(0.173, 0.125, 0.831), // #2C20D4
    cuisine: rgb(0.42, 0.4, 0.659), // #6b66a8
    meta: rgb(0.29, 0.275, 0.439), // #4a4670
    body: rgb(0.122, 0.114, 0.18), // #1f1d2e
    section: rgb(1, 0.369, 0.2), // #FF5E33
    group: rgb(0.173, 0.125, 0.831), // #2C20D4
    measure: rgb(0.353, 0.322, 0.627), // #5A52A0
    nutVal: rgb(0.133, 0.102, 0.478), // #221A7A
    nutLabel: rgb(0.537, 0.514, 0.753), // #8983C0
    tagBg: rgb(0.741, 0.812, 0.31), // #BDCF4F
    tagText: rgb(0.165, 0.145, 0.251), // #2a2540
    rule: rgb(0.9, 0.894, 0.945), // light divider
    src: rgb(0.612, 0.596, 0.733), // #9c98bb
  }

  const doc = await PDFDocument.create()
  const helv = await doc.embedFont(StandardFonts.Helvetica)
  const helvB = await doc.embedFont(StandardFonts.HelveticaBold)
  const serif = await doc.embedFont(StandardFonts.TimesRoman)
  const serifB = await doc.embedFont(StandardFonts.TimesRomanBold)

  const PAGE_W = 612
  const PAGE_H = 792
  const M = 54
  const contentW = PAGE_W - M * 2

  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H])
  let y = PAGE_H - M // y = top of the next thing to draw

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H])
    y = PAGE_H - M
  }
  const ensure = (h: number) => {
    if (y - h < M) newPage()
  }

  const wrap = (str: string, font: PDFFont, size: number, maxW: number): string[] => {
    const words = String(str).split(/\s+/).filter(Boolean)
    const lines: string[] = []
    let cur = ''
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w
      if (!cur || font.widthOfTextAtSize(t, size) <= maxW) cur = t
      else {
        lines.push(cur)
        cur = w
      }
    }
    if (cur) lines.push(cur)
    return lines.length ? lines : ['']
  }

  /** Draw a (possibly wrapping) block of text at the left margin + optional indent. */
  const block = (
    str: string,
    opts: { font: PDFFont; size: number; color: RGB; x?: number; maxW?: number; gap?: number; lead?: number }
  ) => {
    const { font, size, color } = opts
    const x = opts.x ?? M
    const maxW = opts.maxW ?? PAGE_W - x - M
    const lead = opts.lead ?? 1.32
    const lineH = size * lead
    for (const ln of wrap(str, font, size, maxW)) {
      ensure(lineH)
      page.drawText(ln, { x, y: y - size, size, font, color })
      y -= lineH
    }
    if (opts.gap) y -= opts.gap
  }

  const rule = (gapBefore = 4, gapAfter = 8) => {
    y -= gapBefore
    ensure(1)
    page.drawLine({ start: { x: M, y }, end: { x: M + contentW, y }, thickness: 1, color: col.rule })
    y -= gapAfter
  }

  // --- Header ---
  block(recipe.cuisine.toUpperCase(), { font: helv, size: 10, color: col.cuisine, gap: 4 })
  block(recipe.title, { font: serifB, size: 26, color: col.title, gap: 6 })

  const metaParts = [
    `Prep ${recipe.prepTime}`,
    `Cook ${recipe.cookTime}`,
    `Serves ${recipe.servings}${recipe.servingSize ? ` · ${recipe.servingSize}` : ''}`,
  ]
  block(metaParts.join('    ·    '), { font: helv, size: 10.5, color: col.meta, gap: 10 })

  // --- Protein tags as chips ---
  if (recipe.protein.length) {
    const size = 9
    const chipH = 16
    const padX = 9
    const gap = 6
    let x = M
    ensure(chipH + 4)
    for (const p of recipe.protein) {
      const label = proteinLabel(p)
      const w = helvB.widthOfTextAtSize(label, size) + padX * 2
      if (x + w > M + contentW) {
        y -= chipH + gap
        x = M
        ensure(chipH + 4)
      }
      page.drawRectangle({
        x,
        y: y - chipH,
        width: w,
        height: chipH,
        color: col.tagBg,
        borderWidth: 0,
      })
      page.drawText(label, {
        x: x + padX,
        y: y - chipH + (chipH - size) / 2 + 1,
        size,
        font: helvB,
        color: col.tagText,
      })
      x += w + gap
    }
    y -= chipH + 12
  }

  // --- Nutrition (single wrapped line of value + label pairs) ---
  const nut = recipe.nutrition
  if (nut) {
    const parts = NUTRITION_FIELDS.filter((f) => typeof nut[f.key] === 'number').map(
      (f) => `${formatQuantity(nut[f.key] as number)}${f.unit ?? ''} ${f.label}`
    )
    if (parts.length) {
      block(parts.join('   ·   '), { font: helv, size: 10, color: col.nutLabel, gap: 10 })
    }
  }

  // --- Ingredients ---
  block('INGREDIENTS', { font: helvB, size: 12, color: col.section })
  rule(2, 10)

  const nameSize = 11
  const measSize = 10
  for (const { group, items } of groupIngredients(recipe)) {
    if (group) block(group, { font: helvB, size: 11, color: col.group, gap: 3 })
    for (const i of items) {
      const meas = formatMeasure(i.quantity, i.unit, i.altQuantity, i.altUnit)
      const measW = meas ? serif.widthOfTextAtSize(meas, measSize) : 0
      const nameMaxW = contentW - measW - 16
      const nameLines = wrap(i.name, serif, nameSize, nameMaxW)
      const rowH = nameLines.length * nameSize * 1.3 + 5
      ensure(rowH)
      const rowTop = y
      // name (left, may wrap)
      let ly = rowTop
      for (const ln of nameLines) {
        page.drawText(ln, { x: M, y: ly - nameSize, size: nameSize, font: serif, color: col.body })
        ly -= nameSize * 1.3
      }
      // measure (right-aligned on the first line)
      if (meas) {
        page.drawText(meas, {
          x: M + contentW - measW,
          y: rowTop - nameSize,
          size: measSize,
          font: serif,
          color: col.measure,
        })
      }
      y = ly - 3
      // thin divider
      page.drawLine({ start: { x: M, y: y + 1 }, end: { x: M + contentW, y: y + 1 }, thickness: 0.5, color: col.rule })
    }
    y -= 4
  }

  // --- Instructions ---
  y -= 6
  block('INSTRUCTIONS', { font: helvB, size: 12, color: col.section })
  rule(2, 10)

  const stepSize = 11
  const numW = 22
  recipe.steps.forEach((s, idx) => {
    const n = `${idx + 1}.`
    const lines = wrap(s.instruction, serif, stepSize, contentW - numW)
    const blockH = lines.length * stepSize * 1.4
    ensure(blockH + 4)
    const top = y
    page.drawText(n, { x: M, y: top - stepSize, size: stepSize, font: serifB, color: col.title })
    let ly = top
    for (const ln of lines) {
      page.drawText(ln, { x: M + numW, y: ly - stepSize, size: stepSize, font: serif, color: col.body })
      ly -= stepSize * 1.4
    }
    y = ly - 5
  })

  // --- Source footer ---
  y -= 10
  rule(2, 8)
  block(`From ${sourceLabel(recipe.sourceFile)} · shared from Recipe Manager`, {
    font: helv,
    size: 9.5,
    color: col.src,
  })

  return doc.save()
}

/**
 * Generate a PDF of the recipe and hand it to the OS. On iOS (including
 * home-screen PWAs) this opens the native share sheet (Save to Files, AirDrop,
 * Messages, …) via the Web Share API; elsewhere it downloads the file.
 *
 * Returns 'shared' when the OS share sheet was used (or the user dismissed it),
 * 'downloaded' when the file was downloaded, or 'error' if the PDF could not be
 * generated.
 */
export async function exportRecipePdf(recipe: Recipe): Promise<ExportResult> {
  let bytes: Uint8Array
  try {
    bytes = await buildPdf(recipe)
  } catch (err) {
    console.error('PDF export failed', err)
    return 'error'
  }

  const filename = `${slug(recipe.title)}.pdf`
  // Copy into a fresh ArrayBuffer so the Blob gets a clean, correctly-typed buffer.
  const buf = bytes.slice().buffer
  const blob = new Blob([buf], { type: 'application/pdf' })

  // Prefer the native share sheet when it can share files (iOS Safari + PWAs).
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean
  }
  try {
    const file = new File([blob], filename, { type: 'application/pdf' })
    if (typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      await nav.share({ files: [file], title: recipe.title })
      return 'shared'
    }
  } catch (err) {
    // User cancelled the share sheet — treat as success, don't also download.
    if (err && (err as DOMException).name === 'AbortError') return 'shared'
    // Otherwise fall through to a download.
  }

  // Fallback: trigger a download (desktop browsers, Android without file share).
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'downloaded'
}
