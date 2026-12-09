import DOMPurify from 'dompurify'
import { generate, parse, type Selector } from 'css-tree'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const PAINT_ATTRIBUTES = ['fill', 'stroke'] as const
type ColorChanges = Record<string, string>

function elementsIn(root: Element): Element[] {
  return [root, ...Array.from(root.querySelectorAll('*'))]
}

function paintValuesIn(element: Element, attribute: (typeof PAINT_ATTRIBUTES)[number]) {
  const inline = element instanceof SVGElement ? element.style.getPropertyValue(attribute) : ''
  return [element.getAttribute(attribute), inline]
}

function isVisiblePaint(value: string | null): value is string {
  return Boolean(value && value !== 'none' && value !== 'transparent' && !value.startsWith('url('))
}

const COLOR_PROPERTIES = new Set(['fill', 'stroke', 'color', 'stop-color'])
const NUMBER_PROPERTIES = new Set([
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'stop-opacity',
  'stroke-width',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
])
const KEYWORD_PROPERTIES: Record<string, readonly string[]> = {
  'fill-rule': ['nonzero', 'evenodd'],
  'clip-rule': ['nonzero', 'evenodd'],
  'stroke-linecap': ['butt', 'round', 'square'],
  'stroke-linejoin': ['miter', 'round', 'bevel'],
  display: ['inline', 'none'],
  visibility: ['visible', 'hidden', 'collapse'],
}

type StylePriority = [number, number, number, number, number]

function safeStyleValue(property: string, value: string): string | undefined {
  const trimmed = value.trim()
  if (COLOR_PROPERTIES.has(property)) {
    const localPaint = /^url\(\s*['"]?#([\w.-]+)['"]?\s*\)(?:\s+(#[\da-f]{3,8}|[a-z]+))?$/i.exec(
      trimmed
    )
    if (localPaint && (property === 'fill' || property === 'stroke')) {
      return `url(#${localPaint[1]})${localPaint[2] ? ` ${localPaint[2]}` : ''}`
    }
    return /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d\s.,%+/-]+\))$/i.test(trimmed)
      ? trimmed
      : undefined
  }
  if (NUMBER_PROPERTIES.has(property)) {
    return /^[\d\s.,%+-]+(?:px|em|rem|pt|pc|mm|cm|in)?$/i.test(trimmed) ? trimmed : undefined
  }
  return KEYWORD_PROPERTIES[property]?.includes(trimmed.toLowerCase()) ? trimmed : undefined
}

function selectorPriority(selector: Selector): [number, number, number] | undefined {
  const specificity: [number, number, number] = [0, 0, 0]
  let valid = true
  selector.children.forEach(node => {
    if (node.type === 'Combinator') {
      if (![' ', '>', '+', '~'].includes(node.name)) valid = false
    } else if (
      node.type === 'ClassSelector' ||
      node.type === 'IdSelector' ||
      node.type === 'TypeSelector'
    ) {
      if (node.name !== '*' && !/^[a-z_][\w-]*$/i.test(node.name)) valid = false
      if (node.type === 'IdSelector') specificity[0]++
      else if (node.type === 'ClassSelector') specificity[1]++
      else if (node.name !== '*') specificity[2]++
    } else valid = false
  })
  return valid ? specificity : undefined
}

function applySafeStyles(root: Element): void {
  const elements = elementsIn(root)
  const styles = new Map<Element, Map<string, { value: string; priority: StylePriority }>>()
  let order = 0
  const apply = (element: Element, property: string, raw: string, priority: StylePriority) => {
    const value = safeStyleValue(property, raw)
    if (!value) return
    const declarations =
      styles.get(element) ?? new Map<string, { value: string; priority: StylePriority }>()
    const previous = declarations.get(property)
    if (previous) {
      const difference =
        priority.map((part, index) => part - previous.priority[index]).find(part => part !== 0) ?? 0
      if (difference < 0) return
    }
    declarations.set(property, { value, priority })
    styles.set(element, declarations)
  }
  for (const style of root.querySelectorAll('style')) {
    const sheet = parse(style.textContent ?? '', { context: 'stylesheet' })
    if (sheet.type !== 'StyleSheet') continue
    sheet.children.forEach(rule => {
      if (rule.type !== 'Rule' || rule.prelude.type !== 'SelectorList') return
      rule.prelude.children.forEach(selector => {
        if (selector.type !== 'Selector') return
        const specificity = selectorPriority(selector)
        if (!specificity) return
        const query = generate(selector)
        for (const element of elements) {
          if (!element.matches(query)) continue
          rule.block.children.forEach(declaration => {
            if (declaration.type !== 'Declaration') return
            const property = declaration.property.toLowerCase()
            apply(element, property, generate(declaration.value), [
              declaration.important ? 1 : 0,
              ...specificity,
              order++,
            ])
          })
        }
      })
    })
  }
  for (const element of elements) {
    if (!(element instanceof SVGElement) || !element.hasAttribute('style')) continue
    for (const property of [
      ...COLOR_PROPERTIES,
      ...NUMBER_PROPERTIES,
      ...Object.keys(KEYWORD_PROPERTIES),
    ]) {
      const value = element.style.getPropertyValue(property)
      if (value)
        apply(element, property, value, [
          element.style.getPropertyPriority(property) === 'important' ? 1 : 0,
          1000000,
          0,
          0,
          order++,
        ])
    }
  }
  for (const [element, declarations] of styles) {
    for (const [property, declaration] of declarations)
      element.setAttribute(property, declaration.value)
  }
}

function parseSvg(source: string): SVGSVGElement {
  const normalized = source.replace(/<svg\b[^>]*>/i, opening =>
    /\bxmlns\s*=/.test(opening)
      ? opening
      : opening.replace(/<svg/i, `<svg xmlns="${SVG_NAMESPACE}"`)
  )
  const document = new DOMParser().parseFromString(normalized, 'image/svg+xml')
  const root = document.documentElement
  if (root.namespaceURI !== SVG_NAMESPACE || root.localName !== 'svg') {
    throw new Error('无效的 SVG 文件')
  }
  applySafeStyles(root)
  const clean = DOMPurify.sanitize(new XMLSerializer().serializeToString(root), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'animate', 'animateMotion', 'animateTransform', 'set', 'foreignObject'],
    FORBID_ATTR: ['style'],
  })
  const sanitized = new DOMParser().parseFromString(clean, 'image/svg+xml').documentElement
  if (sanitized.namespaceURI !== SVG_NAMESPACE || sanitized.localName !== 'svg') {
    throw new Error('无效的 SVG 文件')
  }
  for (const element of elementsIn(sanitized)) {
    for (const attribute of Array.from(element.attributes)) {
      if (
        /^on/i.test(attribute.localName) ||
        (attribute.localName === 'href' && !attribute.value.startsWith('#')) ||
        attribute.value.includes('\\') ||
        (/url\s*\(/i.test(attribute.value) &&
          !/^url\(\s*['"]?#[\w.-]+['"]?\s*\)$/i.test(attribute.value) &&
          !safeStyleValue(attribute.localName, attribute.value))
      ) {
        element.removeAttributeNode(attribute)
      }
    }
  }
  return sanitized as unknown as SVGSVGElement
}

function paintValues(root: SVGSVGElement): string[] {
  const values = new Set<string>()
  for (const element of elementsIn(root)) {
    for (const attribute of PAINT_ATTRIBUTES) {
      for (const paint of paintValuesIn(element, attribute)) {
        if (isVisiblePaint(paint)) values.add(paint)
      }
    }
  }
  if (values.size === 0) values.add('currentColor')
  return [...values]
}

export function listSvgColors(source: string): string[] {
  return paintValues(parseSvg(source))
}

export function prepareSvg(
  source: string,
  size: number,
  colors: ColorChanges = {},
  markColors = false,
  selectedColor?: string
): string {
  const root = parseSvg(source)
  const elements = elementsIn(root)
  const hasExplicitPaint = elements.some(element =>
    PAINT_ATTRIBUTES.some(attribute => paintValuesIn(element, attribute).some(Boolean))
  )

  if (!root.hasAttribute('viewBox')) {
    const originalWidth = Number.parseFloat(root.getAttribute('width') ?? '')
    const originalHeight = Number.parseFloat(root.getAttribute('height') ?? '')
    if (originalWidth > 0 && originalHeight > 0) {
      root.setAttribute('viewBox', `0 0 ${originalWidth} ${originalHeight}`)
    }
  }
  root.setAttribute('xmlns', SVG_NAMESPACE)
  root.setAttribute('width', String(size))
  root.setAttribute('height', String(size))
  root.style.removeProperty('width')
  root.style.removeProperty('height')
  if (paintValues(root).includes('currentColor') && !root.hasAttribute('color')) {
    root.setAttribute('color', '#53657c')
  }
  if (!hasExplicitPaint) root.setAttribute('fill', colors.currentColor ?? '#53657c')

  if (Object.keys(colors).length > 0) {
    if (colors.currentColor) root.setAttribute('color', colors.currentColor)
    for (const element of elements) {
      for (const attribute of PAINT_ATTRIBUTES) {
        const [value, inline] = paintValuesIn(element, attribute)
        if (value && colors[value]) element.setAttribute(attribute, colors[value])
        if (element instanceof SVGElement && inline && colors[inline])
          element.style.setProperty(attribute, colors[inline])
      }
    }
  }

  if (markColors) {
    const originalRoot = parseSvg(source)
    const originalElements = elementsIn(originalRoot)
    const previewElements = elementsIn(root)
    originalElements.forEach((element, index) => {
      const paint = PAINT_ATTRIBUTES.flatMap(attribute => paintValuesIn(element, attribute)).find(
        isVisiblePaint
      )
      if (paint) {
        previewElements[index].setAttribute('data-icon-color', paint)
        if (paint === selectedColor) {
          previewElements[index].setAttribute('data-icon-selected', 'true')
        }
      }
    })
    if (!hasExplicitPaint) {
      root.setAttribute('data-icon-color', 'currentColor')
      if (selectedColor === 'currentColor') root.setAttribute('data-icon-selected', 'true')
    }
  }

  return new XMLSerializer().serializeToString(root)
}

export function svgToPng(svg: string, size: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext('2d')
      if (!context) {
        URL.revokeObjectURL(url)
        return reject(new Error('无法创建画布'))
      }
      context.drawImage(image, 0, 0, size, size)
      URL.revokeObjectURL(url)
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG 导出失败'))), 'image/png')
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('SVG 加载失败'))
    }
    image.src = url
  })
}
