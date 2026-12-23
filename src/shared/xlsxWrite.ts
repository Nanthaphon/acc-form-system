// Just enough .xlsx writing to build the employee import template and to
// export a document (see features/expense-claim/excelExport).
//
// The template has to carry this system's own lists — its departments, its
// companies, its groups — in its dropdowns, and those lists change from one
// day to the next. A file sitting in public/ cannot know them, so the
// workbook is built here, in the browser, at the moment it is downloaded.
//
// What it can do is exactly what the template uses: several sheets of text,
// a small fixed set of cell styles, column widths and column styles, a frozen
// header row, and data validation (dropdown lists and a minimum length).
// A document export adds real numbers (money with two decimals), real dates
// (a date serial shown dd/mm/yyyy, so Excel can never swap day and month),
// SUM formulas carrying their own result, and ruled table cells — and, to lay a
// sheet out like the printed form, merged cells, a few more borders and fonts,
// and pictures (the company's logo).
// Anything else — comments, charts — is out of scope on purpose.

export type Style =
  | 'body' | 'head' | 'headLeft' | 'req' | 'text' | 'reqText'
  // Ruled table cells of an exported document
  | 'cell' | 'cellHead' | 'cellMoney' | 'cellDate' | 'cellNum' | 'totalLabel' | 'totalMoney'
  // Loose cells of an exported document
  | 'bold' | 'title' | 'date' | 'money' | 'moneyBold' | 'labelRight' | 'labelRightBold'
  // The printed form's own look: company heading, title box, rule under the heading,
  // ruled-off values, the table's plain heading, boxes, paragraphs, notes
  | 'pBrand' | 'pAddress' | 'pTitleBox' | 'pRule' | 'pLabel' | 'pValue' | 'pValueDate' | 'pRight' | 'pCenter'
  | 'pTh' | 'pBox' | 'pPara' | 'pSigLine' | 'pNote' | 'pNoteBold' | 'pVoid'
  | 'labelRightRule' | 'labelRightBoldRule' | 'moneyRule' | 'moneyBoldRule'

// Index into <cellXfs> below. The order here and there must match.
const STYLE_INDEX: Record<Style, number> = {
  body: 0, head: 1, headLeft: 2, req: 3, text: 4, reqText: 5,
  cell: 6, cellHead: 7, cellMoney: 8, cellDate: 9, cellNum: 10, totalLabel: 11, totalMoney: 12,
  bold: 13, title: 14, date: 15, money: 16, moneyBold: 17, labelRight: 18, labelRightBold: 19,
  pBrand: 20, pAddress: 21, pTitleBox: 22, pRule: 23, pLabel: 24, pValue: 25, pValueDate: 26, pRight: 27, pCenter: 28,
  pTh: 29, pBox: 30, pPara: 31, pSigLine: 32, pNote: 33, pNoteBold: 34, pVoid: 35,
  labelRightRule: 36, labelRightBoldRule: 37, moneyRule: 38, moneyBoldRule: 39,
}

/**
 * One cell. A string `v` is always stored as text — Excel never reads it as a
 * number or a date, so an account number keeps its leading zeros. A number
 * `v` is a real number (dates are numbers too: see excelDate). `f` is a
 * formula; `v` then is its result, kept so the file reads right before Excel
 * recalculates it.
 */
export interface Cell { v: string | number; s?: Style; f?: string }

/** "yyyy-mm-dd" or a Date → Excel's date serial (days since 30 Dec 1899). Null when it is not a date. */
export function excelDate(value: string | Date): number | null {
  let y: number, m: number, d: number
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    y = value.getFullYear(); m = value.getMonth() + 1; d = value.getDate()
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
    if (!match) return null
    y = Number(match[1]); m = Number(match[2]); d = Number(match[3])
  }
  const utc = Date.UTC(y, m - 1, d)
  const check = new Date(utc)
  // 2026-02-31 is not a day: refused rather than rolled over into March.
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
  return Math.round((utc - Date.UTC(1899, 11, 30)) / 86_400_000)
}

export interface Validation {
  /** Cell range the rule covers, e.g. "D2:D1000". */
  sqref: string
  type: 'list' | 'minLength'
  /** list: a range such as 'ตัวเลือก'!$B$2:$B$3. minLength: the minimum. */
  formula: string
  /** What happens to a value that breaks the rule. Default: refused. */
  alert?: 'stop' | 'warning'
  errorTitle?: string
  error?: string
}

export interface Sheet {
  name: string
  cols?: { width: number; style?: Style }[]
  rows: (Cell | string | null | undefined)[][]
  rowHeights?: Record<number, number>
  freezeFirstRow?: boolean
  /** Keep this many rows at the top in view while scrolling. */
  freezeRows?: number
  /** Print on A4, scaled to fit the page's width. */
  fitToWidth?: boolean
  validations?: Validation[]
  /** Kept out of the tab bar. Still there for anything that refers to it. */
  hidden?: boolean
  /** Ranges joined into one cell, e.g. "A1:C2". Borders need a styled cell under every part of the range. */
  merges?: string[]
  /** Pictures laid over the sheet. */
  images?: SheetImage[]
  /** No grid on screen — a form to read, not a table to work in. */
  hideGridlines?: boolean
  /** Page margins in inches; centred across the page. */
  margins?: { left: number; right: number; top: number; bottom: number }
}

/**
 * A picture laid over the sheet from one cell's corner. PNG or JPEG only — the
 * two Excel reads everywhere; the caller converts anything else. Sizes are in
 * pixels on screen (96 to the inch).
 */
export interface SheetImage {
  bytes: Uint8Array
  type: 'png' | 'jpeg'
  /** The cell it hangs from, counted from 0, and how far in from that corner. */
  col: number
  row: number
  dx?: number
  dy?: number
  width: number
  height: number
  name?: string
}

// ---------------------------------------------------------------- XML

const esc = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  // Control characters are not allowed in XML at all, and one pasted from
  // somewhere would make Excel call the whole file corrupt.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

/** 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function columnLetter(index: number): string {
  let n = index + 1
  let s = ''
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) }
  return s
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const NAVY = 'FF1E3A5F'
const YELLOW = 'FFFFF3CD'

// Fonts, fills and the combinations of them (cellXfs) the Style names map to.
// Tahoma, because it is the Thai face Excel on Windows renders without
// substituting another font.
// Number formats: 4 is Excel's own "#,##0.00"; 164 is a day-first date that
// reads the same whatever the computer's regional settings are.
const DATE_FMT = 164
const GREY = 'FFEFEFEF'
const STYLES = HEAD +
  `<styleSheet xmlns="${MAIN}">` +
  `<numFmts count="1"><numFmt numFmtId="${DATE_FMT}" formatCode="dd/mm/yyyy"/></numFmts>` +
  '<fonts count="8">' +
    '<font><sz val="10"/><name val="Tahoma"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>' +
    '<font><b/><sz val="10"/><name val="Tahoma"/></font>' +
    '<font><b/><sz val="14"/><name val="Tahoma"/></font>' +
    /* 4 */ '<font><sz val="9"/><name val="Tahoma"/></font>' +
    /* 5 */ '<font><b/><sz val="9"/><name val="Tahoma"/></font>' +
    /* 6 */ '<font><b/><sz val="12"/><name val="Tahoma"/></font>' +
    /* 7 */ '<font><b/><sz val="11"/><color rgb="FFB0453C"/><name val="Tahoma"/></font>' +
  '</fonts>' +
  // The first two fills are required by the format and never used directly.
  '<fills count="5">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    `<fill><patternFill patternType="solid"><fgColor rgb="${NAVY}"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="${YELLOW}"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="${GREY}"/><bgColor indexed="64"/></patternFill></fill>` +
  '</fills>' +
  '<borders count="5">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right>' +
    '<top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>' +
    /* 2 */ '<border><left/><right/><top/><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>' +
    /* 3 */ '<border><left/><right/><top/><bottom style="medium"><color auto="1"/></bottom><diagonal/></border>' +
    /* 4 */ '<border><left/><right/><top style="thin"><color auto="1"/></top><bottom/><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="40">' +
    /* body     */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    /* head     */ '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    /* headLeft */ '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    /* req      */ '<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/>' +
    /* text     */ '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    /* reqText  */ '<xf numFmtId="49" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>' +
    /* cell       */ '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    /* cellHead   */ '<xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    /* cellMoney  */ '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
    /* cellDate   */ `<xf numFmtId="${DATE_FMT}" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>` +
    /* cellNum    */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
    /* totalLabel */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* totalMoney */ '<xf numFmtId="4" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>' +
    /* bold       */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    /* title      */ '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    /* date       */ `<xf numFmtId="${DATE_FMT}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>` +
    /* money      */ '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    /* moneyBold  */ '<xf numFmtId="4" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
    /* labelRight */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* labelRightBold */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* pBrand     */ '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    /* pAddress   */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    /* pTitleBox  */ '<xf numFmtId="0" fontId="6" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    /* pRule      */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyBorder="1"/>' +
    /* pLabel     */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="bottom"/></xf>' +
    /* pValue     */ '<xf numFmtId="49" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="bottom" indent="1"/></xf>' +
    /* pValueDate */ `<xf numFmtId="${DATE_FMT}" fontId="0" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="bottom" indent="1"/></xf>` +
    /* pRight     */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* pCenter    */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>' +
    /* pTh        */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    /* pBox       */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    /* pPara      */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>' +
    /* pSigLine   */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1"/>' +
    /* pNote      */ '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    /* pNoteBold  */ '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    /* pVoid      */ '<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    /* labelRightRule     */ '<xf numFmtId="0" fontId="0" fillId="0" borderId="4" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* labelRightBoldRule */ '<xf numFmtId="0" fontId="2" fillId="0" borderId="4" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    /* moneyRule          */ '<xf numFmtId="4" fontId="0" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    /* moneyBoldRule      */ '<xf numFmtId="4" fontId="2" fillId="0" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>'

function sheetXml(sheet: Sheet, selected: boolean, hasDrawing: boolean): string {
  const parts: string[] = [HEAD, `<worksheet xmlns="${MAIN}" xmlns:r="${REL}">`]
  if (sheet.fitToWidth) parts.push('<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')

  parts.push(`<sheetViews><sheetView${sheet.hideGridlines ? ' showGridLines="0"' : ''} workbookViewId="0"${selected ? ' tabSelected="1"' : ''}>`)
  const frozen = sheet.freezeRows ?? (sheet.freezeFirstRow ? 1 : 0)
  if (frozen > 0) {
    const top = `A${frozen + 1}`
    parts.push(`<pane ySplit="${frozen}" topLeftCell="${top}" activePane="bottomLeft" state="frozen"/>`)
    parts.push(`<selection pane="bottomLeft" activeCell="${top}" sqref="${top}"/>`)
  }
  parts.push('</sheetView></sheetViews>')
  parts.push('<sheetFormatPr defaultRowHeight="15"/>')

  if (sheet.cols?.length) {
    parts.push('<cols>')
    sheet.cols.forEach((c, i) => {
      // A column style is what an empty cell in that column takes on — so the
      // required columns are tinted and the digit columns are text all the way
      // down, without writing out thousands of empty styled cells.
      const style = c.style ? ` style="${STYLE_INDEX[c.style]}"` : ''
      parts.push(`<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"${style}/>`)
    })
    parts.push('</cols>')
  }

  parts.push('<sheetData>')
  sheet.rows.forEach((row, r) => {
    const height = sheet.rowHeights?.[r + 1]
    const attrs = height ? ` ht="${height}" customHeight="1"` : ''
    const cells = row.map((raw, c) => {
      if (raw === null || raw === undefined) return ''
      const cell: Cell = typeof raw === 'string' ? { v: raw } : raw
      const ref = `${columnLetter(c)}${r + 1}`
      const s = cell.s ? ` s="${STYLE_INDEX[cell.s]}"` : ''
      if (cell.f) return `<c r="${ref}"${s}><f>${esc(cell.f)}</f><v>${Number(cell.v) || 0}</v></c>`
      if (typeof cell.v === 'number') {
        return Number.isFinite(cell.v) ? `<c r="${ref}"${s}><v>${cell.v}</v></c>` : (s ? `<c r="${ref}"${s}/>` : '')
      }
      if (cell.v === '') return s ? `<c r="${ref}"${s}/>` : ''
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`
    }).join('')
    parts.push(`<row r="${r + 1}"${attrs}>${cells}</row>`)
  })
  parts.push('</sheetData>')

  // Between the data and the validations, where the format puts it.
  if (sheet.merges?.length) {
    parts.push(`<mergeCells count="${sheet.merges.length}">${sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`)
  }

  if (sheet.validations?.length) {
    parts.push(`<dataValidations count="${sheet.validations.length}">`)
    for (const v of sheet.validations) {
      const kind = v.type === 'list' ? 'type="list"' : 'type="textLength" operator="greaterThanOrEqual"'
      const alert = v.alert === 'warning' ? ' errorStyle="warning"' : ''
      const text = (v.errorTitle ? ` errorTitle="${esc(v.errorTitle)}"` : '') + (v.error ? ` error="${esc(v.error)}"` : '')
      parts.push(
        `<dataValidation ${kind} allowBlank="1" showErrorMessage="1"${alert}${text} sqref="${v.sqref}">` +
        `<formula1>${esc(v.formula)}</formula1></dataValidation>`,
      )
    }
    parts.push('</dataValidations>')
  }

  if (sheet.margins) parts.push('<printOptions horizontalCentered="1"/>')
  const m = sheet.margins ?? { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75 }
  parts.push(`<pageMargins left="${m.left}" right="${m.right}" top="${m.top}" bottom="${m.bottom}" header="0.3" footer="0.3"/>`)
  if (sheet.fitToWidth) parts.push('<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>')
  if (hasDrawing) parts.push('<drawing r:id="rId1"/>')
  parts.push('</worksheet>')
  return parts.join('')
}

type Part = [string, string | Uint8Array]

const EMU_PER_PX = 9525
const SPREADSHEET_DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'
const DRAWING_MAIN = 'http://schemas.openxmlformats.org/drawingml/2006/main'

// The drawing part holding a sheet's pictures, each anchored to a cell's corner
// and sized in pixels — not stretched with the cells under it.
function drawingXml(images: SheetImage[]): string {
  const pics = images.map((img, i) => {
    const cx = Math.round(img.width * EMU_PER_PX)
    const cy = Math.round(img.height * EMU_PER_PX)
    return '<xdr:oneCellAnchor>' +
      `<xdr:from><xdr:col>${img.col}</xdr:col><xdr:colOff>${Math.round((img.dx ?? 0) * EMU_PER_PX)}</xdr:colOff>` +
      `<xdr:row>${img.row}</xdr:row><xdr:rowOff>${Math.round((img.dy ?? 0) * EMU_PER_PX)}</xdr:rowOff></xdr:from>` +
      `<xdr:ext cx="${cx}" cy="${cy}"/>` +
      '<xdr:pic>' +
      `<xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="${esc(img.name ?? `Picture ${i + 1}`)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>` +
      `<xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
      `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>` +
      '</xdr:pic><xdr:clientData/></xdr:oneCellAnchor>'
  }).join('')
  return HEAD + `<xdr:wsDr xmlns:xdr="${SPREADSHEET_DRAWING}" xmlns:a="${DRAWING_MAIN}" xmlns:r="${REL}">${pics}</xdr:wsDr>`
}

function packageParts(sheets: Sheet[]): Part[] {
  const sheetEntries = sheets.map((s, i) =>
    `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')
  const sheetRels = sheets.map((_, i) =>
    `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
  const sheetTypes = sheets.map((_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  const drawingTypes = sheets.map((s, i) => s.images?.length
    ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : '').join('')
  const kinds = new Set(sheets.flatMap(s => s.images ?? []).map(img => img.type))
  const imageTypes = (kinds.has('png') ? '<Default Extension="png" ContentType="image/png"/>' : '') +
    (kinds.has('jpeg') ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : '')

  return [
    ['[Content_Types].xml', HEAD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' + imageTypes +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheetTypes + drawingTypes + '</Types>'],
    ['_rels/.rels', HEAD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', HEAD +
      `<workbook xmlns="${MAIN}" xmlns:r="${REL}">` +
      '<bookViews><workbookView activeTab="0"/></bookViews>' +
      `<sheets>${sheetEntries}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', HEAD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheetRels +
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, i === 0, !!s.images?.length)] as Part),
    ...sheets.flatMap((s, i): Part[] => {
      if (!s.images?.length) return []
      return [
        [`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, HEAD +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`],
        [`xl/drawings/drawing${i + 1}.xml`, drawingXml(s.images)],
        [`xl/drawings/_rels/drawing${i + 1}.xml.rels`, HEAD +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          s.images.map((img, k) =>
            `<Relationship Id="rId${k + 1}" Type="${REL}/image" Target="../media/sheet${i + 1}-image${k + 1}.${img.type === 'jpeg' ? 'jpeg' : 'png'}"/>`).join('') +
          '</Relationships>'],
        ...s.images.map((img, k): Part => [`xl/media/sheet${i + 1}-image${k + 1}.${img.type === 'jpeg' ? 'jpeg' : 'png'}`, img.bytes]),
      ]
    }),
  ]
}

// ---------------------------------------------------------------- zip

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xFFFFFFFF
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  // A copy into a plain ArrayBuffer: the stream takes nothing that might be shared memory.
  const own = new Uint8Array(bytes)
  const source = new ReadableStream<BufferSource>({ start(c) { c.enqueue(own); c.close() } })
  const reader = source.pipeThrough(new CompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

// A fixed, valid DOS timestamp (1 Jan 2020). Nothing reads it, and a constant
// makes two builds of the same lists byte-for-byte identical.
const DOS_TIME = 0
const DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1

async function zip(files: Part[]): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const [name, content] of files) {
    const nameBytes = enc.encode(name)
    const raw = typeof content === 'string' ? enc.encode(content) : content
    const packed = await deflateRaw(raw)
    const crc = crc32(raw)

    const local = new Uint8Array(30 + nameBytes.length + packed.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true)          // names are UTF-8
    lv.setUint16(8, 8, true)               // deflate
    lv.setUint16(10, DOS_TIME, true)
    lv.setUint16(12, DOS_DATE, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, packed.length, true)
    lv.setUint32(22, raw.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    local.set(packed, 30 + nameBytes.length)
    locals.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 8, true)
    cv.setUint16(12, DOS_TIME, true)
    cv.setUint16(14, DOS_DATE, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, packed.length, true)
    cv.setUint32(24, raw.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centrals.push(central)

    offset += local.length
  }

  const centralSize = centrals.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + centralSize + end.length)
  let at = 0
  for (const part of [...locals, ...centrals, end]) { out.set(part, at); at += part.length }
  return out
}

/** The workbook as .xlsx bytes. */
export async function writeXlsx(sheets: Sheet[]): Promise<Uint8Array> {
  return zip(packageParts(sheets))
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
