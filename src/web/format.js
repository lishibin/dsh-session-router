import { locale, t } from './messages.js'

export function el(tag, css, ...children) {
  const node = document.createElement(tag)
  if (css) node.className = css
  node.append(...children.filter(v => v != null && v !== false))
  return node
}

const paths = {
  feedback: 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-6 4v-4H3V6a2 2 0 0 1 2-2zM8 9h8m-8 4h5',
  route: 'M4 5h3c5 0 5 14 10 14h3m-3-3 3 3-3 3M4 19h3c1.2 0 2.3-1 3.1-2.3M14 7.2C15 5.7 16 5 17 5h3m-3-3 3 3-3 3',
  arrow: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  chevron: 'm7 10 5 5 5-5',
  folder: 'M3 7V5a1.5 1.5 0 0 1 1.5-1.5H9l3 3h7A2 2 0 0 1 21 8.5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm0 3h18',
  summary: 'M4 19V5m0 14h17M8 15v-3m5 3V6m5 9V9',
  settings: 'M3 7h3m6 0h9M3 17h10m6 0h2M6 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0m7 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  dot: 'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  pin: 'm14 3 7 7m-6-6-6 5H5l-1 1 10 10 1-1v-4l5-6M9 15l-6 6',
  close: 'm6 6 12 12M6 18 18 6',
  copy: 'M9 9h11v12H9zM5 15H3V3h12v2',
  trash: 'M3 6h18M6 6l1 14h10l1-14m-8 4v6m4-6v6M9 5V3h6v2',
  plus: 'M5 12h14M12 5v14',
  thread: 'M8 18H6l-3 3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8zM8 9h8m-8 4h5',
  check: 'm4 12 5 5L20 6',
  redo: 'M4 10a8 8 0 1 1 1 6M4 4v6h6',
  reply: 'm10 6-6 6 6 6m-6-6h8c5 0 8 2 8 7',
  stop: 'M6 6h12v12H6z',
  edit: 'm5 15 12-12 4 4L9 19l-6 2zm9-9 4 4',
  mark: 'M5 3h2c5 0 3 9 10 9h3M3 12h5m-3 9h2c5 0 3-9 10-9m0-4 4 4-4 4',
}

export function icon(name, size = 17) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round',
    'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(k, v)
  return svg
}

export function nameButton(button, key, glyph, show = true) {
  const label = t(key)
  button.title = label
  button.setAttribute('aria-label', label)
  button.replaceChildren()
  if (glyph) button.append(icon(glyph))
  if (show) button.append(el('span', '', label))
  return button
}

export function button(key, glyph, handle, css = '', show = true) {
  const b = nameButton(el('button', css), key, glyph, show)
  b.type = 'button'
  b.addEventListener('click', handle)
  return b
}

export function time(ms) {
  const date = new Date(ms)
  const today = date.toDateString() === new Date().toDateString()
  const label = date.toLocaleString(locale, {
    ...(today ? {} : { month: 'short', day: 'numeric' }), hour: '2-digit', minute: '2-digit', hour12: false,
  })
  const node = el('time', '', label)
  node.dateTime = date.toISOString()
  node.title = date.toLocaleString(locale)
  return node
}

// Render a small Markdown subset with text nodes. Raw HTML, images, data:
// URLs, scripts and event attributes cannot become executable markup.
function inline(node, line) {
  const tokens = /(\x60[^\x60\n]{1,1024}\x60|\*\*[^*\n]{1,1024}\*\*|\[[^\]\n]{1,160}\]\(https?:\/\/[^\s)<>]{1,2048}\))/gu
  let start = 0
  for (const match of line.matchAll(tokens)) {
    node.append(line.slice(start, match.index))
    const part = match[0]
    if (part.startsWith('**')) node.append(el('strong', '', part.slice(2, -2)))
    else if (part.startsWith('[')) {
      const at = part.indexOf('](')
      const a = el('a', '', part.slice(1, at))
      a.href = part.slice(at + 2, -1)
      a.target = '_blank'
      a.rel = 'noopener noreferrer nofollow'
      a.title = a.href
      node.append(a)
    } else node.append(el('code', '', part.slice(1, -1)))
    start = match.index + part.length
  }
  node.append(line.slice(start))
  return node
}

export function rich(source) {
  const node = el('div', 'rich')
  if (source.split('\n', 2001).length > 2000) {
    node.append(el('p', 'plain', source))
    return node
  }
  let code, list
  for (const line of source.split('\n')) {
    if (/^\s{0,3}\x60{3}/u.test(line)) {
      if (code) code = undefined
      else {
        code = el('code')
        node.append(el('pre', '', code))
      }
      list = undefined
      continue
    }
    if (code) { code.append(line + '\n'); continue }
    const item = line.match(/^\s*(?:([-*+])|\d+\.)\s+(.*)$/u)
    if (item) {
      const tag = item[1] ? 'ul' : 'ol'
      if (list?.localName !== tag) {
        list = el(tag)
        node.append(list)
      }
      list.append(inline(el('li'), item[2]))
      continue
    }
    list = undefined
    if (!line.trim()) continue
    const heading = line.match(/^#{1,6}\s+(.+)$/u)
    const tag = heading ? 'h3' : line.startsWith('> ') ? 'blockquote' : 'p'
    node.append(inline(el(tag), heading ? heading[1] : tag === 'blockquote' ? line.slice(2) : line))
  }
  return node
}
