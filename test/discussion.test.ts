import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { assertDiscuss, assertDiscussStyle, assertFollowUp, assertRound, assertRunId, assertSeat, assertSeatKey, assertTurn } from '../src/main/validate'
import {
  answerPreview,
  changedAnswer,
  debateStep,
  discussionAsked,
  discussionEndNote,
  lengthToKeep,
  passed,
  roundEndNote,
  roundsOfDiscussion,
  splitClosing,
  splitReply,
  stageTitle,
  stoppedNote,
  wordCount
} from '../src/shared/discussion'
import { reportDocument, reportFileName } from '../src/main/reports'
import { MAX_DISCUSS_ROUNDS, finalAnswers, stageKind, turnsHeld, type AgentRun, type DiscussionTurn, type Round } from '../src/shared/types'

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
    // A debate's closing statements are the stage after its last turn.
    assert.equal(assertTurn(MAX_DISCUSS_ROUNDS + 1), MAX_DISCUSS_ROUNDS + 1)
    assert.throws(() => assertTurn(MAX_DISCUSS_ROUNDS + 2))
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
      discussStyle: 'rounds'
    })
    assert.deepEqual(assertFollowUp({}), { question: '', seats: [], hearing: 'own', discuss: 0, discussStyle: 'rounds' })
    assert.equal(assertFollowUp({ question: 'q', seats: ['claude'], discuss: 4, discussStyle: 'debate' }).discussStyle, 'debate')
    assert.throws(() => assertFollowUp({ question: 'x'.repeat(100_001) }), /too long/)
    assert.throws(() => assertFollowUp({ question: 'q', seats: ['llama'] }), /Unknown seat/)
  })
})

// A round of a panel with made-up answers: `opening` by seat, then each stage of its discussion.
const said = (text: string): AgentRun => ({ status: 'done', text }) as AgentRun
const stage = (texts: Record<string, string>, closing = false): DiscussionTurn => ({
  panel: Object.keys(texts),
  agents: Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, said(text)])),
  ...(closing ? { closing: true as const } : {})
})
const round = (opening: Record<string, string>, discussion: DiscussionTurn[], more: Partial<Round> = {}): Round =>
  ({ question: 'Rent or buy?', ...stage(opening), discussion, ...more }) as Round

describe('a debate (#146)', () => {
  test('the style is a debate only when asked for', () => {
    assert.equal(assertDiscussStyle('debate'), 'debate')
    for (const other of ['rounds', undefined, null, 'Debate', 3]) assert.equal(assertDiscussStyle(other), 'rounds')
  })

  test('a pass is "Nothing to add.", however it is set off', () => {
    for (const text of ['Nothing to add.', 'nothing to add', '**Nothing to add.**', '> Nothing more to add.', 'I have nothing to add.', 'Nothing to add.\nMy points stand.']) {
      assert.equal(passed(text), true, text)
    }
  })

  test('a message that argues is not a pass, whatever it opens with', () => {
    assert.equal(passed('@Panelist B: your rent figure leaves out the deposit.'), false)
    assert.equal(passed('Nothing to add. @Panelist B: except that the deposit is missing.'), false)
    assert.equal(passed(`Nothing to add.\n\n${'The deposit still matters. '.repeat(12)}`), false)
    assert.equal(passed('Nothing to add.\nOne.\nTwo.'), false)
    assert.equal(passed('I would add nothing to what Panelist B said about rent, but the deposit is missing.'), false)
    assert.equal(passed(''), false)
  })

  test('a closing statement splits into what changed, what is still disputed and the final answer', () => {
    const parts = splitClosing(
      '## What changed\n- Rent now ranks first (Panelist B: the deposit).\n\n## Still disputed\nNothing.\n\n## Final answer\nRent, then buy.\n\n### Why\nThe deposit.\n\nChanged my answer: yes\n'
    )
    assert.deepEqual(parts, {
      changes: '- Rent now ranks first (Panelist B: the deposit).',
      disputed: 'Nothing.',
      final: 'Rent, then buy.\n\n### Why\nThe deposit.',
      changed: true
    })
  })

  test('a heading inside the final answer does not cut it short', () => {
    const parts = splitClosing('## What changed\nNothing changed.\n\n## Final answer\nBuy.\n\n## What changed since 2020\nRates.\n\nChanged my answer: no')
    assert.equal(parts.final, 'Buy.\n\n## What changed since 2020\nRates.')
    assert.equal(parts.changes, 'Nothing changed.')
    assert.equal(parts.disputed, null)
    assert.equal(parts.changed, false)
  })

  test('a closing statement without the headings is all final answer', () => {
    assert.deepEqual(splitClosing('Buy, as I said.\n\nChanged my answer: no'), { final: 'Buy, as I said.', changes: null, disputed: null, changed: false })
    assert.equal(splitClosing('Buy.').changed, null)
  })

  test('the parts are read in either order', () => {
    const parts = splitClosing('## Still disputed\n- Panelist C on rates.\n\n## What changed\nNothing changed.\n\n## Final answer\nBuy.')
    assert.equal(parts.disputed, '- Panelist C on rates.')
    assert.equal(parts.changes, 'Nothing changed.')
  })

  test('another turn while turns are left, two are in it and someone had something to say', () => {
    assert.deepEqual(debateStep({ held: 0, asked: 4, speakers: 3, allPassed: false, anySaid: false, closed: false }), { next: 'turn' })
    assert.deepEqual(debateStep({ held: 2, asked: 4, speakers: 2, allPassed: false, anySaid: true, closed: false }), { next: 'turn' })
  })

  test('once every panelist passes, the debate is over: closing statements, if anything was said', () => {
    assert.deepEqual(debateStep({ held: 3, asked: 6, speakers: 3, allPassed: true, anySaid: true, closed: false }), { next: 'closing', end: 'settled' })
    // Every panelist passed in the first turn: nothing to change an answer for.
    assert.deepEqual(debateStep({ held: 1, asked: 6, speakers: 3, allPassed: true, anySaid: false, closed: false }), { next: 'admin', end: 'settled' })
  })

  test('the turns asked for are the most it takes, and then it closes without a reason to give', () => {
    assert.deepEqual(debateStep({ held: 4, asked: 4, speakers: 3, allPassed: false, anySaid: true, closed: false }), { next: 'closing' })
  })

  test('with fewer than two left it stops; no opening answers, no debate', () => {
    assert.deepEqual(debateStep({ held: 2, asked: 4, speakers: 1, allPassed: false, anySaid: true, closed: false }), { next: 'closing', end: 'too-few' })
    assert.deepEqual(debateStep({ held: 2, asked: 4, speakers: 0, allPassed: false, anySaid: true, closed: false }), { next: 'admin', end: 'too-few' })
    assert.deepEqual(debateStep({ held: 0, asked: 4, speakers: 1, allPassed: false, anySaid: false, closed: false }), { next: 'admin', end: 'too-few' })
  })

  test('after the closing statements comes the administrator', () => {
    assert.deepEqual(debateStep({ held: 2, asked: 4, speakers: 3, allPassed: false, anySaid: true, closed: true }), { next: 'admin' })
  })

  const debate = round(
    { claude: 'Buy.', codex: 'Rent.', gemini: 'Rent.' },
    [stage({ claude: '@Panelist B: the deposit?', codex: 'Nothing to add.', gemini: '@Panelist A: rates.' }), stage({ claude: '## Final answer\nRent.\n\nChanged my answer: yes', codex: '## Final answer\nRent.' }, true)],
    { discuss: 4, discussStyle: 'debate' }
  )

  test('the stages of a debate: opening answers, turns, closing statements', () => {
    assert.deepEqual([0, 1, 2].map((turn) => stageKind(debate, turn)), ['opening', 'turn', 'closing'])
    assert.equal(turnsHeld(debate), 1)
    assert.deepEqual([0, 1, 2].map((turn) => stageTitle(debate, turn)), ['Opening answers', 'Turn 1 of up to 4', 'Closing statements'])
    const rounds = round({ claude: 'Buy.' }, [stage({ claude: 'Buy still.' })], { discuss: 3 })
    assert.deepEqual([0, 1].map((turn) => stageKind(rounds, turn)), ['opening', 'round'])
    assert.equal(stageTitle(rounds, 1), 'Round 1 of 3')
  })

  test('a final answer is the closing statement, or the opening answer: never a message of the debate', () => {
    const final = finalAnswers(debate)
    assert.deepEqual([...final.keys()].sort(), ['claude', 'codex', 'gemini'])
    assert.equal(final.get('claude')!.turn, 2)
    assert.equal(final.get('gemini')!.text, 'Rent.')
    assert.equal(final.get('gemini')!.turn, 0)
    // In rounds, the last reply is the final answer, as before.
    const rounds = round({ claude: 'Buy.', codex: 'Rent.' }, [stage({ claude: 'Rent, on reflection.' })], { discuss: 2 })
    assert.equal(finalAnswers(rounds).get('claude')!.text, 'Rent, on reflection.')
    assert.equal(finalAnswers(rounds).get('codex')!.turn, 0)
  })

  test('why it stopped early, in words', () => {
    assert.equal(roundEndNote(debate), null)
    assert.equal(roundEndNote({ ...debate, discussionEnd: 'settled' }), 'The debate ended after turn 1: no panelist had anything to add.')
    assert.equal(roundEndNote({ ...debate, discussionEnd: 'summarized' }), 'The closing statements were cut short: you asked for the summary.')
    const open = { ...debate, discussion: debate.discussion!.slice(0, 1) }
    assert.equal(roundEndNote({ ...open, discussionEnd: 'summarized' }), 'The debate stopped in turn 1: you asked for the summary.')
    assert.equal(roundEndNote({ ...open, discussionEnd: 'stopped' }), 'The debate stopped in turn 1: you stopped every agent.')
    assert.equal(roundEndNote({ ...debate, discussion: [], discussionEnd: 'too-few' }), 'There was no debate: fewer than two panelists answered.')
    const rounds = round({ claude: 'Buy.' }, [stage({ claude: 'Buy still.' })], { discuss: 3, discussionEnd: 'settled' })
    assert.equal(roundEndNote(rounds), discussionEndNote('settled', 1))
  })

  test('what was asked for, in words', () => {
    assert.equal(discussionAsked({ discuss: 2 }), `up to ${roundsOfDiscussion(2)}`)
    assert.equal(discussionAsked({ discuss: 5, discussStyle: 'debate' }), 'a debate of up to 5 turns')
    assert.equal(discussionAsked({ discuss: 1, discussStyle: 'debate' }), 'a debate of up to 1 turn')
    assert.equal(discussionAsked({ discussStyle: 'debate' }), '')
  })

  test('a panelist stopped before it wrote: what that leaves of it, by stage', () => {
    assert.match(stoppedNote('opening'), /left it out/)
    assert.match(stoppedNote('round'), /answer from before stands/)
    // In a debate no message is an answer, so what stands is the opening answer.
    for (const kind of ['turn', 'closing'] as const) assert.match(stoppedNote(kind), /opening answer stands/)
  })

  test('a closing statement is saved under a name of its own, and says what it is', () => {
    const run = { ...debate, createdAt: 0, research: false, seats: {}, labels: {} } as unknown as Parameters<typeof reportFileName>[0]
    assert.equal(reportFileName(run, 'claude'), 'claude.md')
    assert.equal(reportFileName(run, 'claude', 2), 'claude-closing.md')
    assert.match(reportDocument(run, 'claude', 'Claude Code', 'FINAL', null, 2), /- Debate: the panelist's closing statement, its final answer after the panel's debate\n/)
    assert.doesNotMatch(reportDocument(run, 'claude', 'Claude Code', 'OPENING', null, 0), /Debate|Discussion/)
    // In rounds, a reply keeps the name it had.
    const rounds = { ...run, discussStyle: undefined, discussion: [stage({ claude: 'Buy still.' })] } as typeof run
    assert.equal(reportFileName(rounds, 'claude', 1), 'claude-discussion-1.md')
    assert.match(reportDocument(rounds, 'claude', 'Claude Code', 'REPLY', null, 1), /- Discussion: the panelist's reply in round 1/)
  })
})
