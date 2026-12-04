import type { Recipe } from '../types'
import { NUTRITION_FIELDS } from '../types'
import { formatMeasure, formatQuantity, proteinLabel, sourceLabel } from './util'

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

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

const PRINT_STYLE_ID = 'recipe-print-style'
const PRINT_ROOT_ID = 'recipe-print-root'

/**
 * Print-only CSS. The recipe node is hidden on screen and only revealed while
 * printing, at which point the app (#root) is hidden instead. All selectors are
 * scoped under #recipe-print-root so they never touch the running app.
 *
 * We print the CURRENT document rather than opening a popup window: iOS
 * home-screen PWAs (standalone mode) open popups as a chrome-less page with no
 * back button, no share sheet and unreliable window.print() — the cause of the
 * "full white page you can't get out of" bug. Same-document printing brings up
 * iOS's native print sheet (with Share → Save to Files / PDF) and returns to the
 * app when dismissed. @page margins mean the status bar is never involved.
 */
const printCss = `
#${PRINT_ROOT_ID} { display: none; }
@media print {
  @page { margin: 18mm; }
  html, body { height: auto !important; background: #fff !important; }
  body { margin: 0 !important; padding: 0 !important; }
  /* Hide the live app; show only the recipe. */
  body > *:not(#${PRINT_ROOT_ID}) { display: none !important; }
  #${PRINT_ROOT_ID} {
    display: block !important;
    position: static !important;
    color: #1f1d2e;
    font-family: Georgia, 'Times New Roman', serif;
    line-height: 1.5;
  }
  #${PRINT_ROOT_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
  #${PRINT_ROOT_ID} .meta,
  #${PRINT_ROOT_ID} .ing em,
  #${PRINT_ROOT_ID} .src,
  #${PRINT_ROOT_ID} .n span,
  #${PRINT_ROOT_ID} .tag,
  #${PRINT_ROOT_ID} h2,
  #${PRINT_ROOT_ID} h3 { font-family: 'Helvetica Neue', Arial, sans-serif; }
  #${PRINT_ROOT_ID} h1 { font-size: 28px; margin: 0 0 4px; color: #2C20D4; }
  #${PRINT_ROOT_ID} .cuisine { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #6b66a8; margin-bottom: 12px; }
  #${PRINT_ROOT_ID} .meta { font-size: 12px; color: #4a4670; display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 14px; }
  #${PRINT_ROOT_ID} .tags { margin-bottom: 16px; }
  #${PRINT_ROOT_ID} .tag { display: inline-block; font-size: 11px; font-weight: 600; color: #2a2540; background: #BDCF4F; border-radius: 4px; padding: 2px 9px; margin-right: 6px; }
  #${PRINT_ROOT_ID} .nut { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 18px; }
  #${PRINT_ROOT_ID} .n { border: 1px solid #e3e0ef; border-radius: 8px; padding: 6px 12px; text-align: center; min-width: 64px; }
  #${PRINT_ROOT_ID} .n b { display: block; font-family: Georgia, serif; font-size: 16px; color: #221A7A; }
  #${PRINT_ROOT_ID} .n b i { font-style: normal; font-size: 10px; color: #8983C0; }
  #${PRINT_ROOT_ID} .n span { display: block; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; color: #8983C0; }
  #${PRINT_ROOT_ID} h2 { font-size: 13px; letter-spacing: .1em; text-transform: uppercase; color: #FF5E33; margin: 22px 0 8px; border-bottom: 1px solid #eee; padding-bottom: 4px; }
  #${PRINT_ROOT_ID} h4 { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 12px; color: #2C20D4; margin: 12px 0 4px; }
  #${PRINT_ROOT_ID} ul.ing { list-style: none; margin: 0; padding: 0; }
  #${PRINT_ROOT_ID} ul.ing li { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; border-bottom: 1px dotted #e7e5f2; }
  #${PRINT_ROOT_ID} ul.ing em { font-style: normal; font-size: 12px; color: #5A52A0; white-space: nowrap; }
  #${PRINT_ROOT_ID} ol.steps { margin: 0; padding-left: 20px; }
  #${PRINT_ROOT_ID} ol.steps li { margin-bottom: 9px; }
  #${PRINT_ROOT_ID} .src { margin-top: 26px; font-size: 11px; color: #9c98bb; border-top: 1px solid #eee; padding-top: 8px; }
}
`

/** Build just the recipe body markup (no <html>/<head>), scoped to the print root. */
function recipeMarkup(recipe: Recipe): string {
  const nut = recipe.nutrition
  const nutRow =
    nut &&
    NUTRITION_FIELDS.filter((f) => typeof nut[f.key] === 'number')
      .map(
        (f) =>
          `<div class="n"><b>${formatQuantity(nut[f.key] as number)}${
            f.unit ? `<i>${f.unit}</i>` : ''
          }</b><span>${esc(f.label)}</span></div>`
      )
      .join('')

  const ingHtml = groupIngredients(recipe)
    .map(({ group, items }) => {
      const rows = items
        .map(
          (i) =>
            `<li><span>${esc(i.name)}</span><em>${esc(
              formatMeasure(i.quantity, i.unit, i.altQuantity, i.altUnit)
            )}</em></li>`
        )
        .join('')
      return `${group ? `<h4>${esc(group)}</h4>` : ''}<ul class="ing">${rows}</ul>`
    })
    .join('')

  const stepsHtml = recipe.steps.map((s) => `<li>${esc(s.instruction)}</li>`).join('')
  const tagsHtml = recipe.protein.map((p) => `<span class="tag">${esc(proteinLabel(p))}</span>`).join('')

  return `
  <div class="cuisine">${esc(recipe.cuisine)}</div>
  <h1>${esc(recipe.title)}</h1>
  <div class="meta">
    <span>Prep ${esc(recipe.prepTime)}</span><span>Cook ${esc(recipe.cookTime)}</span>
    <span>Serves ${recipe.servings}${recipe.servingSize ? ` · ${esc(recipe.servingSize)}` : ''}</span>
  </div>
  ${tagsHtml ? `<div class="tags">${tagsHtml}</div>` : ''}
  ${nutRow ? `<div class="nut">${nutRow}</div>` : ''}
  <h2>Ingredients</h2>
  ${ingHtml}
  <h2>Instructions</h2>
  <ol class="steps">${stepsHtml}</ol>
  <div class="src">From ${esc(sourceLabel(recipe.sourceFile))} · shared from Recipe Manager</div>`
}

/**
 * Render a print-ready view of a recipe and trigger the browser's print dialog,
 * so it can be saved or shared as a PDF. Prints the current document (no popup)
 * so it works inside an iOS home-screen PWA. Always returns true.
 */
export function exportRecipePdf(recipe: Recipe): boolean {
  // Clear any leftovers from a previous export.
  document.getElementById(PRINT_STYLE_ID)?.remove()
  document.getElementById(PRINT_ROOT_ID)?.remove()

  const style = document.createElement('style')
  style.id = PRINT_STYLE_ID
  style.textContent = printCss
  document.head.appendChild(style)

  const root = document.createElement('div')
  root.id = PRINT_ROOT_ID
  root.innerHTML = recipeMarkup(recipe)
  document.body.appendChild(root)

  let done = false
  const cleanup = () => {
    if (done) return
    done = true
    root.remove()
    style.remove()
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup)
  // Fallback in case afterprint never fires (older iOS standalone).
  window.setTimeout(cleanup, 60000)

  // Let layout settle, then open the native print / share sheet.
  window.setTimeout(() => {
    try {
      window.print()
    } catch {
      cleanup()
    }
  }, 100)

  return true
}
