import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { assertDiscuss, assertFollowUp, assertRound, assertRunId, assertSeat, assertSeatKey, assertTurn } from '../src/main/validate'
import { answerPreview, changedAnswer, discussionEndNote, lengthToKeep, roundsOfDiscussion, splitReply, wordCount } from '../src/shared/discussion'
import { MAX_DISCUSS_ROUNDS } from '../src/shared/types'

describe('changedAnswer', () => {
  test('reads the last "Changed my answer" line, however it is set off', () => {
    assert.equal(changedAnswer('…\n\nChanged my answer: yes'), true)
    assert.equal(changedAnswer('**Changed my answer:** No.'), false)
    assert.equal(changedAnswer('changed my answer — yes'), true)
    assert.equal(changedAnswer('Changed my answer: no\n\nOn reflection…\n\nChanged my answer: yes'), true)
  })

  test('a reply that does not say: null', () => {
    assert.equal(changedAnswer('I stand by my answer.'), null)
    assert.equal(changedAnswer(''), null)
  })
})

describe('splitReply', () => {
  test('splits a reply into its response, its revised answer and whether it changed', () => {
    const parts = splitReply('## Discussion\nB makes a fair point about rent.\n\n## Revised answer\nLocation, then rent.\n\nChanged my answer: yes\n')
    assert.deepEqual(parts, { response: 'B makes a fair point about rent.', revised: 'Location, then rent.', changed: true })
  })

  test('a reply without a revised answer is all response', () => {
    assert.deepEqual(splitReply('I agree with A.\n\nChanged my answer: no'), { response: 'I agree with A.', revised: null, changed: false })
  })

  test('a "Changed my answer" line on its own is taken out wherever it is (#136)', () => {
    const parts = splitReply('## Discussion\nFair points.\n\n**Changed my answer:** no.\n\n## Revised answer\nSame as before.\n\nChanged my answer: no')
    assert.equal(parts.response, 'Fair points.')
    assert.equal(parts.revised, 'Same as before.')
  })
})

describe('the text around a discussion', () => {
  test('a short answer is shown whole', () => {
    assert.deepEqual(answerPreview('Short.'), { preview: 'Short.', more: false })
  })

  test('a long answer shows its first paragraphs', () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => `Paragraph ${i} ${'word '.repeat(20).trim()}.`)
    const { preview, more } = answerPreview(paragraphs.join('\n\n'), 300)
    assert.equal(more, true)
    assert.ok(preview.length <= 300)
    assert.ok(preview.startsWith('Paragraph 0'))
  })

  test('a heading followed by one long paragraph shows the start of that paragraph too (#136)', () => {
    const { preview, more } = answerPreview(`## Heading\n\n${'word '.repeat(400)}`, 300)
    assert.equal(more, true)
    assert.ok(preview.startsWith('## Heading\n\nword'))
    assert.ok(preview.endsWith(' …'))
    // The room left after the heading, plus the blank line and the ellipsis.
    assert.ok(preview.length <= 300 + 4)
  })

  test('the length to keep is a range around the opening answer, in words or in characters', () => {
    assert.equal(lengthToKeep('word '.repeat(500)), 'between about 450 and 600 words')
    assert.equal(lengthToKeep('word '.repeat(10)), 'about 10 words')
    assert.match(lengthToKeep('答'.repeat(800)), /^between about [\d,]+ and [\d,]+ characters$/)
    assert.equal(lengthToKeep('   '), '')
  })

  test('counts and notes', () => {
    assert.equal(wordCount('one'), '1 word')
    assert.equal(wordCount(' two  words '), '2 words')
    assert.equal(roundsOfDiscussion(1), '1 round of discussion')
    assert.equal(roundsOfDiscussion(3), '3 rounds of discussion')
    assert.match(discussionEndNote('settled', 2), /after round 2: no panelist changed/)
    assert.match(discussionEndNote('too-few', 0), /^There was no discussion/)
    assert.match(discussionEndNote('stopped', 1), /in round 1: you stopped every agent/)
  })
})

describe('what reaches the main process', () => {
  test('run ids', () => {
    assert.equal(assertRunId('run_2026-12-21_abc'), 'run_2026-12-21_abc')
    for (const bad of ['../etc', 'a/b', '', 'x'.repeat(201), 7, null]) assert.throws(() => assertRunId(bad), /Invalid run id/)
  })

  test('seats: a known CLI, and a model and effort that cannot pass for flags', () => {
    assert.deepEqual(assertSeat({ agent: 'codex', model: ' gpt-6.2-sol ', effort: 'high ' }), { agent: 'codex', model: 'gpt-6.2-sol', effort: 'high' })
    assert.deepEqual(assertSeat({ agent: 'kimi', model: 'kimi-code/k3', effort: '' }), { agent: 'kimi', model: 'kimi-code/k3', effort: '' })
    assert.throws(() => assertSeat({ agent: 'claude', model: '--dangerously-skip-permissions', effort: '' }), /valid model/)
    assert.throws(() => assertSeat({ agent: 'claude', model: '', effort: '-x' }), /valid effort/)
    assert.throws(() => assertSeat({ agent: 'llama', model: '', effort: '' }), /Unknown agent/)
    assert.throws(() => assertSeat(null), /Unknown agent/)
  })

  test('seat keys, rounds and rounds of discussion', () => {
    for (const key of ['admin', 'claude', 'codex-2', 'kimi-12']) assert.equal(assertSeatKey(key), key)
    for (const key of ['llama', 'claude-123', 'Claude', '', 3]) assert.throws(() => assertSeatKey(key), /Unknown seat/)
    assert.equal(assertRound(undefined), 0)
    assert.equal(assertRound(4), 4)
    assert.throws(() => assertRound(-1))
    assert.throws(() => assertRound(1.5))
    assert.equal(assertTurn(MAX_DISCUSS_ROUNDS), MAX_DISCUSS_ROUNDS)
    assert.throws(() => assertTurn(MAX_DISCUSS_ROUNDS + 1))
    assert.equal(assertDiscuss(3), 3)
    assert.equal(assertDiscuss(MAX_DISCUSS_ROUNDS + 1), 0)
    assert.equal(assertDiscuss('3'), 0)
  })

  test('a follow-up: its question, the seats asked (never the administrator) and what they hear', () => {
    assert.deepEqual(assertFollowUp({ question: 'And the rent?', seats: ['claude', 'admin', 'codex-2'], hearing: 'all', discuss: 2 }), {
      question: 'And the rent?',
      seats: ['claude', 'codex-2'],
      hearing: 'all',
      discuss: 2,
    })
    assert.deepEqual(assertFollowUp({}), { question: '', seats: [], hearing: 'own', discuss: 0 })
    assert.throws(() => assertFollowUp({ question: 'x'.repeat(100_001) }), /too long/)
    assert.throws(() => assertFollowUp({ question: 'q', seats: ['llama'] }), /Unknown seat/)
  })
})
