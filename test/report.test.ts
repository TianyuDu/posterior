import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  adminPrompt,
  adminSchema,
  answersAtLength,
  closingPrompt,
  debatePrompt,
  debateTalk,
  discussionPrompt,
  followUpPrompt,
  normalizeReport,
  panelistPrompt
} from '../src/main/prompts'
import { CONSENSUS_LEVELS } from '../src/shared/consensus'
import { numbered, readDebate } from '../src/shared/debate'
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

describe('the prompts of a debate (#146)', () => {
  const question = 'Should a company of 40 people that works remotely require two office days a week?'
  const plain = { research: false, askForRanking: true }
  const openings = [
    { label: 'A', own: false, text: 'OPENING A: require them.' },
    { label: 'B', own: true, text: 'OPENING B: do not.' },
    { label: 'C', own: false, text: 'OPENING C: one day.' }
  ]
  // Turn 1, the reviews: A and B each put a point to the other; C passes.
  const reviews = [
    { label: 'A', text: '@Panelist B: MESSAGE A1 on attrition.' },
    { label: 'B', text: '@Panelist A: MESSAGE B1 on commutes.' },
    { label: 'C', text: 'Nothing to add.' }
  ]
  // Turn 2, the rebuttals: B accepts A's point, A does not accept B's, and C puts a point to all.
  const rebuttals = [
    { label: 'A', text: 'Re B1: Not accepted. REPLY A on commutes.' },
    { label: 'B', text: 'Re A1: Accepted. REPLY B on attrition.' },
    { label: 'C', text: '@All: POINT C1 on cost.' }
  ]
  const none = readDebate([], PANEL)
  const talk = readDebate([reviews], PANEL)
  /** A debate's turns as the administrator is given them. */
  const heard = talk.turns.map((messages) => messages.map((message) => ({ label: message.label, text: numbered(message) })))
  const openingsOf = (label: string) => openings.map((answer) => ({ ...answer, own: answer.label === label }))

  test('each prompt differs per panelist, per turn and from the closing statement within the 160 characters the readers compare', () => {
    const starts = new Set<string>()
    const panel = labels(6)
    for (const label of panel) {
      for (let turn = 1; turn <= 12; turn++) starts.add(debatePrompt(question.repeat(5), label, turn, 12, openings, none, plain).slice(0, 160))
      starts.add(closingPrompt(question.repeat(5), label, openings, talk, plain).slice(0, 160))
      starts.add(discussionPrompt(question.repeat(5), label, 1, 12, openings, plain).slice(0, 160))
    }
    assert.equal(starts.size, 6 * 14)
  })

  test('the first turn raises points; nobody has been put one yet', () => {
    const prompt = debatePrompt(question, 'B', 1, 4, openings, none, plain)
    assert.ok(prompt.startsWith('Panel debate, turn 1 of at most 4. You are Panelist B. The question: Should a company'))
    assert.ok(prompt.includes('<answer from="Panelist B, you">\nOPENING B: do not.\n</answer>'))
    assert.ok(prompt.includes('<answer from="Panelist A">\nOPENING A: require them.\n</answer>'))
    assert.ok(!prompt.includes('<debate>') && !prompt.includes('<your-turn>'))
    assert.ok(!prompt.includes('First reply to every point you owe a reply to') && !prompt.includes('Withdraw'))
    assert.ok(prompt.includes('If you have no point to raise, reply with the single line "Nothing to add."'))
    // The example names another panelist, never the reader.
    assert.ok(prompt.includes('"@Panelist A:"'))
    assert.ok(!prompt.includes('turn of the debate:'))
  })

  test('it runs as the review of a paper: the app numbers the points, a point may go to all, and everyone reads everything (#148)', () => {
    const prompt = debatePrompt(question, 'B', 1, 4, openings, none, plain)
    assert.ok(prompt.includes('The debate runs as the review of a paper does.'))
    assert.ok(prompt.includes('Every panelist reads every message, whoever it is put to.'))
    assert.ok(prompt.includes('start it with "@All:" instead'))
    assert.ok(prompt.includes('Do not number your points: the app numbers them after your letter (B1, B2, …)'))
  })

  test('the panelists argue as people do across a table, and keep the marks the app reads exact (#149)', () => {
    const first = debatePrompt(question, 'B', 1, 4, openings, none, plain)
    assert.ok(first.includes('Say it as you would to colleagues across a table. The review gives the debate its form, not its voice:'))
    assert.ok(first.includes('- Speak to the panelist as "you", in your own voice, and lead with the claim, in short sentences.'))
    assert.ok(first.includes('- Make each point one the panel can picture or check: a number, a worked case, a comparison, a question the claim cannot answer.'))
    // Lively is held to the argument and to the confidence a panelist has.
    assert.ok(first.includes('- Aim at the argument, never at the panelist: no mockery, no flattery, no thanks, and no summary of what was said.'))
    assert.ok(first.includes('Lively is not louder: claim no more certainty than you have, and cut any line that adds colour without an argument.'))
    // No point has been put to anyone yet: only a point's mark is named, and nothing is said of replies.
    assert.ok(first.includes('- The mark that opens a point stays exactly as asked ("@Panelist A:" or "@All:"). What follows it is yours.'))
    assert.ok(!first.includes('When a point put to you is right') && !first.includes('word for word'))
    const later = debatePrompt(question, 'B', 2, 4, openings, talk, plain)
    assert.ok(later.includes('When a point put to you is right, say so as plainly, and be as plain about what you do not know.'))
    assert.ok(
      later.includes(
        '- The marks stay exactly as asked: "@Panelist A:" or "@All:" to open a point, "Re" and the number to open a reply, then the verdict, word for word as given above. What follows them is yours.'
      )
    )
    // It comes after what to write and before the pass line, which stays as it was.
    const order = ['Write one short message to the panel:', '- Keep it short:', 'Say it as you would', 'If you owe no reply', '<question>'].map((part) => later.indexOf(part))
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order))
    // The closing statement is an answer, read on its own: it is not asked for in that voice.
    assert.ok(!closingPrompt(question, 'B', openings, talk, plain).includes('across a table'))
    // Nor is a reply in a discussion in rounds, which answers the question again.
    assert.ok(!discussionPrompt(question, 'B', 1, 4, openings, plain).includes('across a table'))
  })

  test('a later turn replies to what it owes first, by number and with a verdict, and reads the whole debate', () => {
    const prompt = debatePrompt(question, 'B', 2, 4, openings, talk, plain)
    assert.ok(prompt.includes('- First reply to every point you owe a reply to'))
    // The example cites the point this panelist owes a reply to.
    assert.ok(prompt.includes('("Re A1:"), then your verdict as its first words, "Accepted.", "Partly accepted." or "Not accepted."'))
    // Every point carries the number the app gave it.
    assert.ok(prompt.includes('<turn number="1">\n<message from="Panelist A">\n[A1] @Panelist B: MESSAGE A1 on attrition.\n</message>'))
    assert.ok(prompt.includes('<message from="Panelist B, you">\n[B1] @Panelist A: MESSAGE B1 on commutes.\n</message>'))
    assert.ok(prompt.includes('<message from="Panelist C">\nNothing to add.\n</message>'))
    assert.ok(prompt.includes('how many do, is not a reason') && prompt.includes('Withdraw a point of yours on the same terms.'))
    assert.ok(prompt.includes('If you owe no reply, no reply to your points calls for an answer and you have no new point to raise'))
  })

  test('a panelist is handed the points it owes a reply to, and what came back on its own (#148)', () => {
    const prompt = debatePrompt(question, 'B', 2, 4, openings, talk, plain)
    assert.ok(
      prompt.includes('<your-turn>\nPoints you owe a reply to:\n- [A1] from Panelist A, turn 1: MESSAGE A1 on attrition.\n\nReplies to your points in turn 1:\n- None.\n</your-turn>\n\n---')
    )
    // C was put no point and raised none.
    assert.ok(debatePrompt(question, 'C', 2, 4, openingsOf('C'), talk, plain).includes('Points you owe a reply to:\n- None.\n\nReplies to your points in turn 1:\n- None.\n</your-turn>'))

    // After the rebuttals: B has replied, its own point was not accepted, and C put a point to all.
    const later = readDebate([reviews, rebuttals], PANEL)
    const third = debatePrompt(question, 'B', 3, 4, openings, later, plain)
    assert.ok(
      third.includes(
        'Points you owe a reply to:\n- None.\n\nReplies to your points in turn 2:\n- [B1], which you put to Panelist A. Panelist A replied: Not accepted. REPLY A on commutes.\n\nPoints put to the whole panel in turn 2, which no one owes a reply to:\n- [C1] from Panelist C: POINT C1 on cost.\n</your-turn>'
      )
    )
    assert.ok(third.includes('("Re B1: Withdrawn.")') && third.includes('("Re B1: …")'))
    assert.ok(third.includes('<message from="Panelist C">\n[C1] @All: POINT C1 on cost.\n</message>'))
    assert.ok(third.includes('<message from="Panelist A">\nRe B1: Not accepted. REPLY A on commutes.\n</message>'))
    // C put its point to all in turn 2, so nothing has come back on it yet.
    assert.ok(debatePrompt(question, 'C', 3, 4, openingsOf('C'), later, plain).includes('Replies to your points in turn 2:\n- None.'))

    // B argues on, so A owes a second reply, and is shown what B answered.
    const again = readDebate([reviews, rebuttals, [{ label: 'B', text: 'Re B1: AGAIN B on commutes.' }]], PANEL)
    const fourth = debatePrompt(question, 'A', 4, 4, openingsOf('A'), again, plain)
    assert.ok(fourth.includes('Points you owe a reply to:\n- [B1] from Panelist B. You replied in turn 2, and Panelist B answered in turn 3: AGAIN B on commutes.'))
    // A long point is cut in the list; the debate above holds it whole.
    const long = readDebate([[{ label: 'A', text: `@Panelist B: ${'word '.repeat(200)}END` }]], PANEL)
    const cut = debatePrompt(question, 'B', 2, 4, openings, long, plain)
    assert.ok(cut.includes('word word …\n') && cut.includes('word END\n</message>'))
  })

  test('the last turn says that a new point can only be answered in a closing statement', () => {
    const later = readDebate([reviews, rebuttals], PANEL)
    assert.ok(debatePrompt(question, 'B', 4, 4, openings, later, plain).includes('- This is the last turn of the debate: a point you raise now can be answered only in a closing statement'))
    assert.ok(!debatePrompt(question, 'B', 3, 4, openings, later, plain).includes('turn of the debate:'))
    assert.ok(debatePrompt(question, 'B', 1, 1, openings, none, plain).includes('- This is the only turn of the debate:'))
  })

  test('a message is not an answer: no ranking, no table of numbers, and no answering again', () => {
    const prompt = debatePrompt(question, 'B', 2, 4, openings, talk, plain)
    assert.ok(prompt.includes('Do not answer the question again'))
    assert.ok(!prompt.includes('numbered list'))
    assert.ok(!prompt.includes('a low, a most likely and a high value'))
    assert.ok(prompt.includes('Do not use tools, browse, or run commands.'))
    assert.ok(!prompt.includes('check it and say what you found'))
    assert.ok(debatePrompt(question, 'B', 2, 4, openings, talk, { research: true, askForRanking: true }).includes('check it and say what you found'))
  })

  test('the closing statement: reasons first, the final answer last and at the length of the opening one', () => {
    const prompt = closingPrompt(question, 'B', openings, talk, { ...plain, keep: 'between about 450 and 600 words' })
    assert.ok(prompt.startsWith('Panel debate, closing statement. You are Panelist B. The question: Should a company'))
    const order = ['## What changed', '## Still disputed', '## Final answer', 'Changed my answer: yes'].map((part) => prompt.indexOf(part))
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order))
    assert.ok(prompt.includes('as long as your opening answer was: between about 450 and 600 words'))
    assert.ok(prompt.includes('debated this question for 1 turn, as the review of a paper runs'))
    assert.ok(prompt.includes('none sees another'))
    assert.ok(prompt.includes('[A1] @Panelist B: MESSAGE A1 on attrition.') && prompt.includes('OPENING C: one day.'))
    // It is an answer, so it is asked for as one.
    assert.ok(prompt.includes('numbered list') && prompt.includes('a low, a most likely and a high value'))
  })

  test('the closing statement cites the points by number, and is handed the points never replied to (#148)', () => {
    const prompt = closingPrompt(question, 'B', openings, talk, plain)
    assert.ok(prompt.includes('the panelist, the point\'s number where it has one ("A1") and the argument that made you change it'))
    assert.ok(prompt.includes('Where you accepted a point, in whole or in part, or had no answer to one, change your answer to match.'))
    assert.ok(
      prompt.includes(
        '<not-replied-to>\nYou have not replied to this point put to you. Weigh it now as you would in a reply, and say what you made of it under "What changed" or "Still disputed":\n- [A1] from Panelist A, turn 1: MESSAGE A1 on attrition.\n</not-replied-to>\n\n---'
      )
    )
    // Once replied to, nothing is handed over; nor to a panelist that was put no point.
    assert.ok(!closingPrompt(question, 'B', openings, readDebate([reviews, rebuttals], PANEL), plain).includes('<not-replied-to>'))
    assert.ok(!closingPrompt(question, 'C', openingsOf('C'), talk, plain).includes('<not-replied-to>'))
  })

  test('a long debate leaves out its oldest turns, never the last two', () => {
    const turns = readDebate(
      Array.from({ length: 6 }, (_, i) => [{ label: 'A', text: `TURN ${i + 1} ${'x'.repeat(900)}` }]),
      PANEL
    )
    assert.ok(debateTalk(turns).includes('TURN 1 ') && !debateTalk(turns).includes('left out'))
    const fitted = debateTalk(turns, 'A', 3200)
    assert.ok(fitted.includes('(Turns 1 to 3 are left out for length.)'), fitted.slice(0, 80))
    assert.ok(!fitted.includes('TURN 3 ') && fitted.includes('TURN 4 ') && fitted.includes('TURN 6 '))
    const tight = debateTalk(turns, 'A', 10)
    assert.ok(tight.includes('(Turns 1 to 4 are left out for length.)') && tight.includes('TURN 5 ') && tight.includes('TURN 6 '))
    assert.equal(debateTalk(none), '')
  })

  test('the administrator reads the turns, who passed and the closing statements, and where the final answers are', () => {
    const answers = openings.map(({ label, text }) => ({ label, text }))
    const prompt = adminPrompt(question, answers, undefined, {
      style: 'debate',
      rounds: 4,
      end: 'settled',
      turns: [heard[0], [{ label: 'A', text: 'Nothing to add.' }, { label: 'B', text: 'Nothing to add.' }]],
      closing: [{ label: 'A', text: '## Final answer\nCLOSING A' }, { label: 'B', text: '## Final answer\nCLOSING B' }]
    })
    assert.ok(prompt.includes('Then the panel debated the answers for 2 turns, as the review of a paper runs'))
    assert.ok(prompt.includes('It ended after turn 2 of at most 4, because no panelist had anything more to add.'))
    // The panelists argue with some life (#149): the administrator weighs what was shown, not how it was said.
    assert.ok(
      prompt.includes(
        "without seeing the others' closing statements. The panelists were asked to argue plainly and with some life: weigh what an argument shows, never how forcefully it is put. Your job is to collect"
      )
    )
    // The points carry their numbers, which the replies cite; the summary is asked to do without them.
    assert.ok(prompt.includes('## Debate, turn 1') && prompt.includes('### Panelist A\n\n[A1] @Panelist B: MESSAGE A1 on attrition.'))
    assert.ok(prompt.includes("The number in brackets before a point is the app's") && prompt.includes('do not cite its number ("A1")'))
    assert.ok(prompt.includes('(Panelist C had nothing to add in this turn.)'))
    assert.ok(prompt.includes('(Panelist A, Panelist B had nothing to add in this turn.)') && prompt.includes('(Panelist C wrote nothing in this turn.)'))
    assert.ok(prompt.includes('## Closing statements') && prompt.includes('### Panelist B\n\n## Final answer\nCLOSING B'))
    assert.ok(prompt.includes('(Panelist C gave no closing statement.)'))
    assert.ok(
      prompt.includes(
        'is under "Final answer" in its closing statement. A panelist that gave no closing statement keeps its opening answer, without what it plainly accepted or withdrew in the debate.'
      )
    )
    assert.ok(prompt.includes('1 for the first turn of the debate') && prompt.includes('which disagreements still stand after it'))
    assert.ok(!prompt.includes('round of discussion') && !prompt.includes('Revised answer'))
  })

  test('a debate cut short before its closing statements says so', () => {
    const answers = openings.map(({ label, text }) => ({ label, text }))
    const prompt = adminPrompt(question, answers, undefined, { style: 'debate', rounds: 4, end: 'summarized', turns: [heard[0]] })
    assert.ok(prompt.includes('It was cut short in turn 1, when the user asked for your summary'))
    assert.ok(prompt.includes('No closing statements were given.') && !prompt.includes('## Closing statements'))
    assert.ok(
      prompt.includes("No panelist gave a closing statement, so each panelist's final answer is its opening answer, without what it plainly accepted or withdrew in the debate.")
    )
  })

  test('closing statements asked for and cut short before any was given: the turns were whole, and no statement is listed', () => {
    const answers = openings.map(({ label, text }) => ({ label, text }))
    const turns = [heard[0]]
    const stopped = adminPrompt(question, answers, undefined, { style: 'debate', rounds: 1, end: 'stopped', turns, closing: [] })
    assert.ok(stopped.includes('The panelists were then asked for their closing statements, but the user stopped every panelist before any was given.'))
    // The turn itself was not cut short, so the prompt must not say it was.
    assert.ok(!stopped.includes('It was cut short in turn') && !stopped.includes('## Closing statements') && !stopped.includes('gave no closing statement.)'))
    assert.ok(stopped.includes("No panelist gave a closing statement, so each panelist's final answer is its opening answer"))
    const summarized = adminPrompt(question, answers, undefined, { style: 'debate', rounds: 1, end: 'summarized', turns, closing: [] })
    assert.ok(summarized.includes('but the user asked for your summary before any was given.'))
    // Every panelist failed to give one, with no one stopping them.
    const failed = adminPrompt(question, answers, undefined, { style: 'debate', rounds: 1, turns, closing: [] })
    assert.ok(failed.includes('The panelists were then asked for their closing statements, but none gave one.'))
  })

  test('a discussion in rounds reads as it did', () => {
    const answers = openings.map(({ label, text }) => ({ label, text }))
    const prompt = adminPrompt(question, answers, undefined, { rounds: 2, turns: [[{ label: 'A', text: '## Discussion\nFine.\n\n## Revised answer\nSame.\n\nChanged my answer: no' }]] })
    assert.ok(prompt.includes('Then the panel discussed the answers for 1 round'))
    assert.ok(prompt.includes("Each panelist's final answer is the revised answer in its last reply, or its opening answer if it gave no reply."))
    assert.ok(prompt.includes('1 for the first round of discussion, and so on.') && !prompt.includes('debate'))
    assert.ok(!prompt.includes('how forcefully'))
  })
})
