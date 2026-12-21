import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { adminPrompt, adminSchema, answersAtLength, discussionPrompt, followUpPrompt, normalizeReport, panelistPrompt } from '../src/main/prompts'
import { CONSENSUS_LEVELS } from '../src/shared/consensus'
import { labels } from './helpers'

const PANEL = ['A', 'B', 'C']

/** A report the way an administrator might send it: labels written out, ranks as text, gaps. */
const sloppy = {
  summary_markdown: '  The panel agrees on location first.  ',
  factors: [
    { name: 'Hours', description: 'Open late', positions: [{ panelist: 'C', rank: 3, note: 'late nights' }] },
    {
      name: 'Location',
      description: 'Near campus',
      positions: [
        { panelist: 'Panelist A', rank: '1', note: 'foot traffic' },
        { panelist: 'b', rank: 1.6, note: 'rent' },
        { panelist: 'C', rank: 1, note: 'visibility' },
      ],
    },
    { name: 'Price', description: '', positions: [{ panelist: 'A', rank: 2, note: 'students' }, { panelist: 'B', rank: 0, note: 'ignored' }, { panelist: 'Z', rank: 1, note: 'not on the panel' }] },
    { name: '', description: 'no name', positions: [] },
    null,
  ],
  estimates: [
    {
      name: 'Startup cost',
      unit: 'USD',
      positions: [
        { panelist: 'A', low: '~120,000', likely: 150000, high: '1.8e5', note: 'lease' },
        { panelist: 'B', low: '\u221250', likely: '0.75×', high: 'n/a', note: '' },
      ],
    },
    { name: 'Nobody knows', unit: 'USD', positions: [{ panelist: 'A', low: null, likely: 'unknown', high: null, note: 'no idea' }] },
  ],
  consensus: { rationale: 'Same first factor.', score: '72/100' },
  disagreements: [{ topic: 'Menu', detail: 'Size' }, { topic: '', detail: '' }],
  unique_insights: [{ panelist: 'panelist c', point: 'Exam weeks' }, { panelist: 'A', point: '' }],
  admin_additions: ['  Check permits ', '', null],
  points: [
    { point: 'Location first', weight: 5, raised_by: 'A, B and Panelist C' },
    { point: 'Hours', raised_by: ['C', 'C', 'Z'] },
    { point: 'Price', weight: '0.4', raised_by: ['A'], round: '1', held_by: 'A & B' },
    { point: '', weight: 3, raised_by: ['A'] },
  ],
}

describe('normalizeReport', () => {
  const report = normalizeReport(sloppy, PANEL)!

  test('gives every factor one position per panelist, ranks read and repaired', () => {
    const location = report.factors.find((f) => f.name === 'Location')!
    assert.deepEqual(location.positions, [
      { panelist: 'A', rank: 1, note: 'foot traffic' },
      { panelist: 'B', rank: 2, note: 'rent' },
      { panelist: 'C', rank: 1, note: 'visibility' },
    ])
    const price = report.factors.find((f) => f.name === 'Price')!
    // A rank below 1 is no rank, and a position without a rank keeps no note.
    assert.deepEqual(price.positions[1], { panelist: 'B', rank: null, note: '' })
    assert.equal(price.positions.length, 3)
  })

  test('drops factors without a name and sorts by coverage, then by average rank', () => {
    assert.deepEqual(
      report.factors.map((f) => f.name),
      ['Location', 'Price', 'Hours'],
    )
  })

  test('reads numbers written as text and drops quantities nobody gave a number for', () => {
    assert.equal(report.estimates!.length, 1)
    assert.deepEqual(
      report.estimates![0].positions.map((p) => [p.panelist, p.low, p.likely, p.high]),
      [
        ['A', 120000, 150000, 180000],
        ['B', -50, 0.75, null],
        ['C', null, null, null],
      ],
    )
  })

  test('brings the consensus score within 0 to 100', () => {
    assert.deepEqual(report.consensus, { score: 72, reason: 'Same first factor.' })
    const score = (consensus: unknown, panel = PANEL) => normalizeReport({ summary_markdown: '', consensus }, panel)!.consensus!.score
    assert.equal(score({ score: 0.72 }), 72)
    assert.equal(score({ score: 140 }), 100)
    assert.equal(score({ score: -3 }), 0)
    assert.equal(score('64'), 64)
    assert.equal(score({ score: null }), null)
    assert.equal(score({ score: 'high' }), null)
    assert.equal(score({ score: 80 }, ['A']), null, 'one answer is not rated')
  })

  test('cleans the points: weights from 1 to 3 (2 when none), labels on the panel, each once', () => {
    assert.deepEqual(report.points, [
      { point: 'Location first', weight: 3, raised_by: ['A', 'B', 'C'] },
      { point: 'Hours', weight: 2, raised_by: ['C'] },
      { point: 'Price', weight: 1, raised_by: ['A'], round: 1, held_by: ['A', 'B'] },
    ])
  })

  test('trims text and drops empty entries', () => {
    assert.equal(report.summary_markdown, 'The panel agrees on location first.')
    assert.deepEqual(report.disagreements, [{ topic: 'Menu', detail: 'Size' }])
    assert.deepEqual(report.unique_insights, [{ panelist: 'C', point: 'Exam weeks' }])
    assert.deepEqual(report.admin_additions, ['Check permits'])
  })

  test('repairing a repaired report changes nothing', () => {
    assert.deepEqual(normalizeReport(report, PANEL), report)
  })

  test('has every field the administrator’s schema asks for', () => {
    for (const discussed of [false, true]) {
      for (const key of adminSchema(discussed).required) assert.ok(key in report, `${key} (discussed: ${discussed})`)
    }
  })

  test('what is no report: null', () => {
    for (const raw of [null, undefined, 'text', 42, [], {}, { verdict: 'yes' }]) assert.equal(normalizeReport(raw, PANEL), null, JSON.stringify(raw))
    assert.ok(normalizeReport({ summary_markdown: 'Only a summary.' }, PANEL))
  })
})

describe('prompts', () => {
  const question = 'What matters most when opening a bubble tea shop near a university campus?'

  test("a panelist's prompt opens with the question, and a follow-up's with its own", () => {
    assert.ok(panelistPrompt(`  ${question}\n`, false, true).startsWith(`${question}\n\n---\n`))
    const prompt = followUpPrompt('And the rent?', 'own', 'A', [{ question, asked: true, answers: [{ label: 'A', own: true, text: 'Location.' }] }], {
      research: false,
      askForRanking: false,
    })
    assert.ok(prompt.startsWith('Follow-up question: And the rent?'))
  })

  test('a follow-up heard alone carries only the panelist’s own answer', () => {
    const earlier = [
      {
        question,
        asked: true,
        answers: [
          { label: 'A', own: true, text: 'OWN ANSWER' },
          { label: 'B', own: false, text: 'OTHER ANSWER' },
        ],
      },
    ]
    const own = followUpPrompt('And the rent?', 'own', 'A', earlier, { research: false, askForRanking: false })
    const all = followUpPrompt('And the rent?', 'all', 'A', earlier, { research: false, askForRanking: false })
    assert.ok(own.includes('OWN ANSWER') && !own.includes('OTHER ANSWER'))
    assert.ok(all.includes('OWN ANSWER') && all.includes('OTHER ANSWER'))
  })

  test("a discussion round's prompt differs per panelist and per round within the 160 characters the readers compare", () => {
    const panel = labels(6)
    const answers = panel.map((label) => ({ label, own: false, text: `Answer from ${label}.` }))
    const starts = new Set<string>()
    for (let turn = 1; turn <= 12; turn++) {
      for (const label of panel) {
        const mine = answers.map((a) => ({ ...a, own: a.label === label }))
        starts.add(discussionPrompt(question.repeat(5), label, turn, 12, mine, { research: false, askForRanking: false }).slice(0, 160))
      }
    }
    assert.equal(starts.size, 6 * 12)
  })

  test("the administrator's prompt carries every answer by label and the whole consensus scale", () => {
    const prompt = adminPrompt(question, [
      { label: 'A', text: 'First answer.' },
      { label: 'B', text: 'Second answer.' },
    ])
    assert.ok(prompt.includes('### Panelist A\n\nFirst answer.'))
    assert.ok(prompt.includes('### Panelist B\n\nSecond answer.'))
    for (const level of CONSENSUS_LEVELS) assert.ok(prompt.includes(`${level.min} to ${level.max}, ${level.label.toLowerCase()}`), level.label)
  })

  test('answers that fit are given whole; too long, the others give only their revised answers, then are cut', () => {
    const reply = (label: string, size: number) => `## Discussion\n${'d'.repeat(size)}\n\n## Revised answer\n${label}${'r'.repeat(size)}\n\nChanged my answer: no`
    const answers = [
      { label: 'A', own: true, text: reply('A', 1000) },
      { label: 'B', own: false, text: reply('B', 1000) },
    ]
    assert.deepEqual(answersAtLength(answers, 10_000), { texts: answers.map((a) => a.text.trim()), note: '' })

    const shorter = answersAtLength(answers, 3200)
    assert.equal(shorter.texts[0], answers[0].text.trim(), 'its own reply stays whole')
    assert.ok(shorter.texts[1].startsWith('B') && !shorter.texts[1].includes('Discussion'))
    assert.match(shorter.note, /revised answers alone/)

    const cut = answersAtLength(answers, 1000)
    assert.match(cut.note, /cut short/)
    assert.ok(cut.texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0) <= 1000)
    for (const text of cut.texts) assert.ok(text.endsWith('(The rest is left out for length.)'))
  })
})
