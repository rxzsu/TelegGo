import { describe, expect, test } from 'bun:test'
import {
  documentMessageContent,
  extractText,
  formatUserStatus,
  historyKey,
  lastMessageInfo,
  minithumbnailUrl,
  parseReactions,
  pickPhotoSize,
  toTopicId,
} from './telegram'

test('documentMessageContent wraps local file in inputDocument', () => {
  const payload = documentMessageContent('/tmp/file.pdf', 'notes')
  expect(payload['@type']).toBe('inputMessageDocument')
  const document = payload.document as Record<string, any>
  expect(document['@type']).toBe('inputDocument')
  expect(document.document).toEqual({ '@type': 'inputFileLocal', path: '/tmp/file.pdf' })
  expect((payload as any).caption).toEqual({ '@type': 'formattedText', text: 'notes' })
  expect((documentMessageContent('/tmp/file.pdf', '') as any).caption).toBeUndefined()
})

describe('extractText', () => {
  test('returns plain message text', () => {
    expect(extractText({ '@type': 'messageText', text: { text: 'privet' } })).toBe('privet')
  })

  test('labels non-text content and handles empty input', () => {
    expect(extractText({ '@type': 'messagePhoto' })).toBe('[Photo]')
    expect(extractText(undefined)).toBe('')
  })
})

describe('parseReactions', () => {
  test('keeps emoji reactions with defaults', () => {
    expect(
      parseReactions([
        { type: { '@type': 'reactionTypeEmoji', emoji: '👍' } },
        { type: { '@type': 'reactionTypeCustomEmoji', custom_emoji_id: 1 }, total_count: 5 },
      ])
    ).toEqual([{ emoji: '👍', count: 1, isChosen: false }])
  })

  test('returns undefined when there are no reactions', () => {
    expect(parseReactions(undefined)).toBeUndefined()
    expect(parseReactions([])).toBeUndefined()
  })
})

describe('toTopicId', () => {
  test('reads forum and thread topics', () => {
    expect(toTopicId({ '@type': 'messageTopicForum', forum_topic_id: 7 })).toBe(7)
    expect(toTopicId({ '@type': 'messageTopicThread', message_thread_id: 9 })).toBe(9)
    expect(toTopicId(undefined)).toBeUndefined()
  })
})

describe('pickPhotoSize', () => {
  const photo = {
    sizes: [
      { width: 100, height: 100, photo: { id: 1 } },
      { width: 800, height: 600, photo: { id: 2 } },
      { width: 1600, height: 1200, photo: { id: 3 } },
    ],
  }

  test('picks the largest size within the limit', () => {
    expect(pickPhotoSize(photo, 800).id).toBe(2)
  })

  test('handles empty photos', () => {
    expect(pickPhotoSize(undefined, 800)).toBeUndefined()
  })
})

test('lastMessageInfo uses a thumbnail instead of the [Photo] label', () => {
  const photo = lastMessageInfo({
    '@type': 'messagePhoto',
    caption: { text: 'подпись' },
    photo: { minithumbnail: { data: 'AAA=' } },
  })
  expect(photo.text).toBe('подпись')
  expect(photo.photoUrl).toBe('data:image/jpeg;base64,AAA=')

  const video = lastMessageInfo({
    '@type': 'messageVideo',
    caption: { text: 'ролик' },
    video: { minithumbnail: { data: 'BBB=' } },
  })
  expect(video.text).toBe('ролик')
  expect(video.photoUrl).toBe('data:image/jpeg;base64,BBB=')

  const note = lastMessageInfo({
    '@type': 'messageVideoNote',
    video_note: { minithumbnail: { data: 'CCC=' } },
  })
  expect(note.text).toBe('')
  expect(note.photoUrl).toBe('data:image/jpeg;base64,CCC=')

  expect(lastMessageInfo({ '@type': 'messagePhoto', photo: {} }).text).toBe('')
  expect(lastMessageInfo({ '@type': 'messageText', text: { text: 'привет' } })).toEqual({ text: 'привет' })
})

test('minithumbnailUrl builds a jpeg data URL', () => {
  expect(minithumbnailUrl({ minithumbnail: { data: 'AAA=' } })).toBe('data:image/jpeg;base64,AAA=')
  expect(minithumbnailUrl({})).toBeUndefined()
})

test('formatUserStatus maps common statuses', () => {
  expect(formatUserStatus({ '@type': 'userStatusOnline' })).toBe('в сети')
  expect(formatUserStatus({ '@type': 'userStatusRecently' })).toBe('был(а) недавно')
  expect(formatUserStatus(null)).toBe('')
})

test('historyKey separates chats and topics', () => {
  expect(historyKey(42, null)).toBe('42')
  expect(historyKey(42, 7)).toBe('42:7')
})
