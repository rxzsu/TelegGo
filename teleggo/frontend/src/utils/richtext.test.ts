import { describe, expect, test } from 'bun:test'
import {
  escapeHtml,
  formatTextHtml,
  renderLatex,
  renderRichBlocks,
  renderRichText,
  richMessagePlainText,
} from './richtext'

describe('formatTextHtml', () => {
  test('escapes plain text', () => {
    expect(formatTextHtml('<b>&')).toBe('&lt;b&gt;&amp;')
  })

  test('wraps bold and link entities', () => {
    const html = formatTextHtml('привет example.com', [
      { offset: 0, length: 6, type: { '@type': 'textEntityTypeBold' } },
      { offset: 7, length: 11, type: { '@type': 'textEntityTypeUrl' } },
    ])
    expect(html).toContain('<strong>привет</strong>')
    expect(html).toContain('<a href="https://example.com"')
  })

  test('uses explicit textUrl href', () => {
    const html = formatTextHtml('site', [
      { offset: 0, length: 4, type: { '@type': 'textEntityTypeTextUrl', url: 'https://example.com' } },
    ])
    expect(html).toContain('href="https://example.com"')
  })
})

test('renderLatex outputs KaTeX markup', () => {
  expect(renderLatex('x^2')).toContain('katex')
  expect(renderLatex('\\unknown')).toContain('katex')
})

test('renderRichText handles rich text nodes', () => {
  expect(renderRichText({ '@type': 'richTextBold', text: { '@type': 'richTextPlain', text: 'жирный' } })).toBe('<strong>жирный</strong>')
  expect(renderRichText({ '@type': 'richTexts', texts: [{ '@type': 'richTextPlain', text: 'a' }, { '@type': 'richTextItalic', text: { '@type': 'richTextPlain', text: 'b' } }] })).toBe('a<em>b</em>')
})

test('renderRichBlocks renders math and paragraphs', () => {
  const html = renderRichBlocks([
    { '@type': 'pageBlockParagraph', text: { '@type': 'richTextPlain', text: 'текст' } },
    { '@type': 'pageBlockMathematicalExpression', expression: 'E=mc^2' },
  ])
  expect(html).toContain('<p>текст</p>')
  expect(html).toContain('katex')
})

test('richMessagePlainText flattens blocks', () => {
  const rich = {
    blocks: [
      { '@type': 'pageBlockParagraph', text: { '@type': 'richTextPlain', text: 'одна строка' } },
      { '@type': 'pageBlockParagraph', text: { '@type': 'richTexts', texts: [{ '@type': 'richTextPlain', text: ' вторая' }] } },
    ],
  }
  expect(richMessagePlainText(rich)).toBe('одна строка вторая')
})

test('escapeHtml escapes quotes', () => {
  expect(escapeHtml(`"'`)).toBe('&quot;&#39;')
})
