import { describe, expect, test } from 'bun:test'
import { formatDateLabel, formatTime, getInitials } from './format'

describe('getInitials', () => {
  test('uses first letters of two words', () => {
    expect(getInitials('Иван Петров')).toBe('ИП')
  })

  test('falls back to first two characters', () => {
    expect(getInitials('Telegram')).toBe('TE')
    expect(getInitials('')).toBe('?')
  })
})

test('formatTime returns empty string for missing date', () => {
  expect(formatTime(0)).toBe('')
})

describe('formatDateLabel', () => {
  test('handles today, yesterday and empty values', () => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime() / 1000
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).getTime() / 1000

    expect(formatDateLabel(0)).toBe('')
    expect(formatDateLabel(today)).toBe('Сегодня')
    expect(formatDateLabel(yesterday)).toBe('Вчера')
  })
})
