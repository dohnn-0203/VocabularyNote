// Coordinates in the original image. k is the slope of a line, relative to its left edge.
export type ImagePixels = { width: number, height: number, data: Uint8ClampedArray | Uint8Array }
type Rect = { x: number, y: number, w: number, h: number }
type Box = Rect & { k: number }
type Mark = Rect & { n: number, red: number }
type Page = ReturnType<typeof maskPage>
export type Region = { width: number, height: number, data: Uint8Array }

// Use a running window for uneven lighting near book spines. Keep coloured ink
// distinct so pencil marks can be suppressed when re-reading a definition.
function maskPage({ width: w, height: h, data }: ImagePixels) {
  const gray = new Uint8Array(w * h), ink = new Uint8Array(w * h)
  const scale = Math.min(w, h) / 2000, d = Math.max(2, Math.round(28 * scale))
  const columns = new Uint32Array(w)
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.min(data[4*i], data[4*i+1], data[4*i+2])
  }
  function adjust(row: number, sign: number) {
    for (let x = 0; x < w; x++) columns[x] += sign * gray[row*w+x]
  }
  for (let y = 1; y < Math.min(d, h); y++) adjust(y, 1)
  for (let y = 0; y < h; y++) {
    const t = Math.max(0, y-d), b = Math.min(h-1, y+d)
    if (y+d < h) adjust(b, 1)
    if (y > d) adjust(t, -1)
    let sum = 0
    for (let i = 1; i < Math.min(d, w); i++) sum += columns[i]
    for (let x = 0; x < w; x++) {
      const l = Math.max(0, x-d), r = Math.min(w-1, x+d), k = y*w+x
      if (x+d < w) sum += columns[r]
      if (x > d) sum -= columns[l]
      const mean = sum / ((b-t) * (r-l))
      if (gray[k] < mean * .76 - 4) ink[k] = data[4*k] - data[4*k+1] > 28 ? 2 : 1
    }
  }
  return { ink, gray, w, h, scale }
}

function components({ ink, w, h, scale }: Page) {
  const pixels = ink.slice(), marks: Mark[] = [], stack: number[] = []
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue
    let n = 0, left = w, right = 0, top = h, bottom = 0, red = 0
    stack.push(i)
    pixels[i] = 0
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = Math.floor(p / w)
      n++
      if (ink[p] === 2) red++
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
      for (let s = 0; s < 4; s++) {
        const q = s === 0 ? p+1 : s === 1 ? p-1 : s === 2 ? p+w : p-w
        if (pixels[q] && (s > 1 || (s === 0 ? x < w-1 : x > 0))) {
          pixels[q] = 0
          stack.push(q)
        }
      }
    }
    if (n > scale * scale * 9) {
      marks.push({ x: left, y: top, w: right-left+1, h: bottom-top+1, n, red: red/n })
    }
  }
  return marks
}

// The right column can have a different slope on each row of a curved page.
// A good angle concentrates the ink into lines with clear gaps between them.
function findLines(page: Page, badge: Mark) {
  const { x, y, h: em } = badge
  const box = { x: x-.2*em, y: y-.42*em, w: page.w*.969-x, h: 7*em, k: 0 }
  const hits = new Int32Array(Math.round(box.h))
  function project(k: number) {
    hits.fill(0)
    for (let i = 0; i < Math.floor(box.w); i += 2) {
      let pos = Math.round(box.y + k*i) * page.w + Math.round(box.x) + i
      for (let j = 0; j < hits.length; j++, pos += page.w) {
        if (page.ink[pos]) hits[j]++
      }
    }
    return hits.reduce((s, n) => s + n*n, 0)
  }
  let best = 0
  for (let a = -40; a <= 40; a++) {
    const score = project(a/250)
    if (score > best) { best = score; box.k = a/250 }
  }
  project(box.k)
  const bands: { start: number, end: number }[] = []
  let last = -Infinity
  for (let i = 0; i < hits.length; i++) {
    if (hits[i] < Math.min(1.14*em, box.w*.05)) continue
    if (i - last > .2*em) bands.push({ start: i, end: i })
    last = i
    bands[bands.length-1].end = i
  }
  const examples = bands.filter(b => b.start > 1.45*em && b.end-b.start > .4*em)
    .map(({ start, end }) => ({ ...box, y: box.y+start-.36*em, h: end-start+.67*em }))
  return { box, examples }
}

function trimMargins(page: Page, rect: Box, em: number) {
  const ranges: { start: number, end: number }[] = []
  let last = -Infinity
  for (let i = 0; i < rect.w; i++) {
    let count = 0
    let p = Math.round(rect.y + rect.k*i)*page.w + Math.round(rect.x) + i
    for (let j = 0; j < rect.h; j++, p += page.w) if (page.ink[p]) count++
    if (count < em*.07) continue
    if (i - last > 1.45*em) ranges.push({ start: i, end: i })
    ranges[ranges.length-1].end = last = i
  }
  const [range] = ranges.sort((a, b) => (b.end-b.start) - (a.end-a.start))
  if (!range || range.end - range.start < em*.5) return []
  const offset = range.start - .14*em
  return [{ ...rect, x: rect.x + offset, y: rect.y + rect.k*offset, w: range.end-range.start + .28*em }]
}

function crop(page: Page, box: Box, colourOnly = false): Region {
  const width = Math.round(box.w), height = Math.round(box.h)
  const data = new Uint8Array(width * height)
  for (let i = 0; i < width; i++) {
    let p = Math.round(box.y + box.k*i)*page.w + Math.round(box.x) + i
    for (let j = 0; j < height; j++, p += page.w) {
      data[j*width+i] = colourOnly ? (page.ink[p] === 2 ? 0 : 255) : page.gray[p] ?? 255
    }
  }
  return { width, height, data }
}

function badgeLetter(page: Page, badge: Mark) {
  const region = crop(page, { ...badge, k: 0 })
  const x = badge.w / 2, y = badge.h / 2
  for (let i = 0; i < region.data.length; i++) {
    const distance = Math.hypot((i % badge.w - x) / x, (Math.floor(i / badge.w) - y) / y)
    region.data[i] = distance < .79 ? 255 - region.data[i] : 255
  }
  return region
}

export const maxRows = 24

// A pen stroke can bridge several letters on a photographed page. Interpolate
// only long, near-continuous runs and keep the original for comparison.
export function withoutStroke(region: Region): Region | undefined {
  const { width, height, data } = region
  const limit = .84 * data.reduce((sum, pixel) => sum + pixel, 0) / data.length
  const radius = Math.max(2, Math.round(height / 16))
  let pixels: Uint8Array | undefined
  for (let y = radius; y < height-radius; y++) {
    let begin = y*width, gap = 0
    for (let p = begin; p < (y+1)*width; p++) {
      if (data[p] < limit) gap = 0
      else if (++gap >= 2) {
        if (p - begin > 1.35*height) {
          pixels ??= data.slice()
          for (let i = begin; i < p; i++) {
            pixels[i] = (data[i-width*radius] + data[i+width*radius]) / 2
          }
        }
        begin = p+1
      }
    }
  }
  if (pixels) return { width, height, data: pixels }
}

export function textbookRows(image: ImagePixels) {
  const page = maskPage(image)
  const marks = components(page)
  // Align repeated part-of-speech badges with a bold headword to the left.
  const dots = marks.filter(g => g.red > .67 && g.h > page.scale*13 && g.h < page.w*.09
    && Math.abs(g.w/g.h-1) < .29 && g.n > .55*g.w*g.h && g.x < page.w*.85)
  if (!dots.length || dots.length > 500) return []
  const [anchors] = dots.map(d => dots.filter(b => Math.abs(d.x-b.x) < d.h && Math.abs(d.h-b.h) < d.h*.45))
    .sort((a, b) => b.length-a.length)
  const rows = []
  let nextTop = 0
  for (const anchor of anchors) {
    const { x, y, h: em } = anchor
    if (y < nextTop) continue
    const bold = marks.filter(g => g.x > .03*page.w && g.x+g.w < x-.7*em && g.y > y+.92*em && g.y < y+3.2*em
      && g.n > .32*g.h*g.w && g.h > .55*em && g.h < 1.9*em && g.red < .1)
    if (bold.length < 2) continue
    nextTop = y + 4*em
    const left = Math.min(...bold.map(b => b.x)), top = Math.min(...bold.map(b => b.y))
    const right = Math.max(...bold.map(b => b.x+b.w)), bottom = Math.max(...bold.map(b => b.y+b.h))
    const head = { x: left-.2*em, y: top-.27*em, w: right-left+.4*em, h: bottom-top+.47*em, k: 0 }
    const { box, examples } = findLines(page, anchor)
    const badges = dots.filter(b => b.x >= x && Math.abs(b.y-y-(b.x-x)*box.k) < .6*em).sort((a, b) => a.x-b.x)
    const definitions = badges.flatMap((b, i) => {
      const start = b.x + b.w + .06*em
      const width = (badges[i+1]?.x ?? box.x+box.w) - start - .06*em
      return trimMargins(page, { x: start, y: b.y-.19*em, w: width, h: 1.38*em, k: box.k }, em)
    })
    rows.push({
      badge: badgeLetter(page, anchor),
      head: crop(page, head),
      meanings: definitions.map(rect => ({ normal: crop(page, rect), colour: crop(page, rect, true) })),
      lines: examples.flatMap(rect => trimMargins(page, rect, em)).map(b => crop(page, b)),
    })
    if (rows.length === maxRows) break
  }
  return rows
}
