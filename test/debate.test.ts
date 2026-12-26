import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ALL,
  debateEdges,
  debateOf,
  decidingReply,
  noReplyWhy,
  numbered,
  owedBy,
  pointState,
  putToAll,
  readDebate,
  repliedTo,
  repliesTo,
  segmentsOf,
  stateName,
  strandsOf,
  turnAtWork,
  verdictOf,
  withVerdict,
  type DebateSaid
} from '../src/shared/debate'
import { passed } from '../src/shared/discussion'
import type { AgentRun, DiscussionTurn } from '../src/shared/types'

const said = (messages: Record<string, string>): DebateSaid[] => Object.entries(messages).map(([label, text]) => ({ label, text }))

// A review, the rebuttals and what the reviewers made of them: three panelists, three turns.
const REVIEW = said({
  A: '@Panelist B: Your rent figure leaves out the deposit.\n\nWith it, buying costs more for six years.\n\n@Panelist C: A 3% rise in prices is not in any source you cite.',
  B: '@Panelist A: You rank the commute last, yet it is an hour a day.',
  C: 'Nothing to add.'
})
const REBUTTAL = said({
  A: 'Re B1: Partly accepted. An hour a day matters, so the commute moves up; it still ranks below the price.',
  B: 'Re A1: Accepted. The deposit is missing, and with it buying costs more at first.',
  C: 'Re A2: Not accepted. The 3% is the ten-year average in the table I quote.\n\n@All: No one has priced the cost of moving again.'
})
const RESPONSE = said({
  A: 'Re A2: Withdrawn. The table does give 3%.\n\nRe C1: Accepted. Moving again costs a year of savings.',
  B: 'Nothing to add.',
  C: 'Nothing to add.'
})
const PANEL = ['A', 'B', 'C']

describe('the parts of a message (#148)', () => {
  test('a point starts at "@Panelist X:" and runs to the next marker, over paragraphs', () => {
    const [first, second] = segmentsOf(REVIEW[0].text)
    assert.deepEqual([first.kind, first.to, first.body], ['point', 'B', 'Your rent figure leaves out the deposit.\n\nWith it, buying costs more for six years.'])
    assert.deepEqual([second.kind, second.to, second.body], ['point', 'C', 'A 3% rise in prices is not in any source you cite.'])
    // The parts, joined, are the message.
    assert.equal(segmentsOf(REVIEW[0].text).map((segment) => segment.raw).join(''), REVIEW[0].text)
  })

  test('a marker is read however a model sets it off', () => {
    for (const marker of ['@Panelist B:', '**@Panelist B:**', '- @Panelist B —', '> @panelist b,', '1. @Panelist B:', '@B:', '**@B** -', '[A3] @Panelist B:', 'A3 → @Panelist B:', '@Panelist B']) {
      const [segment] = segmentsOf(`${marker} the deposit is missing.`)
      assert.deepEqual([segment.kind, segment.to, segment.body], ['point', 'B', 'the deposit is missing.'], marker)
    }
    for (const marker of ['@All:', '**@All:**', '@all —', '@Everyone:']) {
      const [segment] = segmentsOf(`${marker} no one priced the move.`)
      assert.deepEqual([segment.kind, segment.to, segment.body], ['point', ALL, 'no one priced the move.'], marker)
    }
  })

  test('a reply starts at "Re B1:", with the verdict it opens with', () => {
    for (const marker of ['Re B1:', '**Re B1:**', 'Re: B1 —', 'Re [B1]:', 'Reply to B1:', 're b1:', '- Re B1 (Panelist B):', 'Re B-1:']) {
      const [segment] = segmentsOf(`${marker} Not accepted. The table gives 3%.`)
      assert.deepEqual([segment.kind, segment.id, segment.verdict, segment.body], ['reply', 'B1', 'rejected', 'Not accepted. The table gives 3%.'], marker)
    }
    assert.deepEqual(segmentsOf('Re B1 and C2: Accepted.')[0].ids, ['B1', 'C2'])
    assert.deepEqual(segmentsOf('Re B1, C2 & A12: Accepted.')[0].ids, ['B1', 'C2', 'A12'])
  })

  test('what is neither is text: a preamble, a mention inside a sentence, a marker in a code block', () => {
    const segments = segmentsOf('Two things.\n\n@Panelist B: the deposit.\n\n```\n@Panelist C: not a point\n```\nI agree with @Panelist C here. Re the deposit: see above.')
    assert.deepEqual(segments.map((segment) => segment.kind), ['text', 'point'])
    assert.equal(segments[0].body, 'Two things.')
    assert.ok(segments[1].body.includes('I agree with @Panelist C here.'))
    assert.deepEqual(segmentsOf('I see no error in the others’ answers.').map((segment) => segment.kind), ['text'])
    assert.deepEqual(segmentsOf(''), [])
  })

  test('the verdict is read from the first words only', () => {
    assert.equal(verdictOf('Accepted. The deposit is missing.'), 'accepted')
    assert.equal(verdictOf('**Partly accepted.** The commute matters.'), 'partly')
    assert.equal(verdictOf('Accepted in part: the commute matters.'), 'partly')
    assert.equal(verdictOf('Partially accepted'), 'partly')
    assert.equal(verdictOf('Not accepted. The table gives 3%.'), 'rejected')
    assert.equal(verdictOf('Rejected: the table gives 3%.'), 'rejected')
    assert.equal(verdictOf('Conceded.'), 'accepted')
    assert.equal(verdictOf('Conceded in part.'), 'partly')
    assert.equal(verdictOf('Withdrawn. The table does give 3%.'), 'withdrawn')
    assert.equal(verdictOf('The table gives 3%, so this is not accepted.'), null)
    assert.equal(verdictOf('Acceptable in theory, but no.'), null)
  })

  test('a reply reads with its verdict in bold, and as written when it gives none or set it off itself', () => {
    assert.equal(withVerdict('Not accepted. The table gives 3%.'), '**Not accepted.** The table gives 3%.')
    assert.equal(withVerdict('Accepted in part: the commute matters.'), '**Accepted in part:** the commute matters.')
    assert.equal(withVerdict('Partly accepted'), '**Partly accepted**')
    assert.equal(withVerdict('Withdrawn, since the table gives 3%.'), '**Withdrawn**, since the table gives 3%.')
    assert.equal(withVerdict('**Accepted.** The deposit is missing.'), '**Accepted.** The deposit is missing.')
    assert.equal(withVerdict('The table gives 3%.'), 'The table gives 3%.')
    assert.equal(withVerdict(''), '')
  })

  test('a reply is not a pass, whatever it opens with', () => {
    assert.equal(passed('Nothing to add.\nRe B1: Accepted.'), false)
    assert.equal(passed('Nothing to add. @All: except the move.'), false)
    assert.equal(passed('Nothing to add.'), true)
  })
})

describe('a lively debate is read like a plain one (#149)', () => {
  // The panelists are asked to argue as people do across a table. What follows a mark is theirs:
  // questions, dashes, quotes, a dry remark. The marks, and the verdict as a reply's first words, are
  // read as before.
  const LIVELY = [
    said({
      A: '@Panelist B: You price the office and forget the flights. Four on-sites for 40 people — what does that come to?\n\n@All: Nobody here has said where the 40 live. Until someone does, are we not all guessing?',
      B: '@Panelist A: "Culture" is doing a lot of work in your answer. Which decision gets better on a Tuesday in the office?\n\n@Panelist C: One day a week is a commute with no team at the end of it. Who is in on your day?',
      C: 'Nothing to add — yet.'
    }),
    said({
      A: 'Re B1: Not accepted — and here is why: onboarding. A junior learns by overhearing, and nobody overhears a calendar invite.',
      B: 'Re A1: Accepted, and it stings: the flights are not in my table. At about 600 a head, that is 96,000 a year.\n\nRe A2: Partly accepted! Twelve of them are in one city; for the rest, yes, we are guessing.',
      C: "Re B2: Fair enough, you have me there.\n\nRe A2: You're right. I assumed one city and never said so."
    })
  ]

  test('the points and the verdicts are read, whatever the voice', () => {
    const debate = readDebate(LIVELY, PANEL)
    assert.deepEqual(
      debate.points.map((point) => [point.id, point.to]),
      [
        ['A1', 'B'],
        ['A2', ALL],
        ['B1', 'A'],
        ['B2', 'C']
      ]
    )
    // What a point says is kept as written.
    assert.equal(debate.points[0].text, 'You price the office and forget the flights. Four on-sites for 40 people — what does that come to?')
    assert.equal(debate.points[2].text, '"Culture" is doing a lot of work in your answer. Which decision gets better on a Tuesday in the office?')
    const state = (id: string) => pointState(debate.points.find((point) => point.id === id)!)
    assert.equal(state('A1'), 'accepted')
    assert.equal(state('B1'), 'rejected')
    // Put to all: B gave a verdict and C replied without one, so B's stands, and both replied.
    assert.equal(state('A2'), 'partly')
    assert.equal(repliedTo(debate.points[1]), 2)
    // A pass with a remark is still a pass.
    assert.equal(passed('Nothing to add — yet.'), true)
  })

  test('the verdict is the first words of a reply: what comes before it hides it, and the reply is still shown', () => {
    assert.equal(verdictOf('Not accepted — and here is why: onboarding.'), 'rejected')
    assert.equal(verdictOf('Accepted, and it stings: the flights are not in my table.'), 'accepted')
    assert.equal(verdictOf('Partly accepted! Twelve of them are in one city.'), 'partly')
    assert.equal(withVerdict('Not accepted — and here is why: onboarding.'), '**Not accepted** — and here is why: onboarding.')
    assert.equal(withVerdict('Accepted, and it stings.'), '**Accepted**, and it stings.')
    assert.equal(withVerdict('Partly accepted! Twelve of them are in one city.'), '**Partly accepted!** Twelve of them are in one city.')
    // Said another way, a verdict is not guessed at: a wrong one would mislead more than a missing one.
    for (const reply of ['Fair enough, you have me there.', "You're right. I assumed one city.", 'No. The flights are in my table.', 'Ouch. Accepted.']) assert.equal(verdictOf(reply), null, reply)
    // Such a reply is tied to its point all the same, and the point reads as replied to, with no verdict.
    const debate = readDebate(LIVELY, PANEL)
    const point = debate.points.find((each) => each.id === 'B2')!
    assert.equal(pointState(point), 'answered')
    assert.equal(decidingReply(point)?.text, 'Fair enough, you have me there.')
    assert.deepEqual(owedBy(debate, 'C'), [])
  })
})

describe('a debate read as reviews and rebuttals (#148)', () => {
  const debate = readDebate([REVIEW, REBUTTAL, RESPONSE], PANEL)
  const point = (id: string) => debate.points.find((p) => p.id === id)!

  test('the points are numbered after their author, in the order raised, across the turns', () => {
    assert.deepEqual(
      debate.points.map(({ id, from, to, turn }) => [id, from, to, turn]),
      [
        ['A1', 'A', 'B', 1],
        ['A2', 'A', 'C', 1],
        ['B1', 'B', 'A', 1],
        ['C1', 'C', ALL, 2]
      ]
    )
    assert.equal(point('A1').text, 'Your rent figure leaves out the deposit.\n\nWith it, buying costs more for six years.')
    // A later point of the same author takes the next number, whatever number it wrote itself.
    const more = readDebate([REVIEW, said({ A: '[A1] @Panelist B: And the fees.' })], PANEL)
    assert.deepEqual(more.points.map((p) => p.id), ['A1', 'A2', 'B1', 'A3'])
  })

  test('a reply is tied to the point it cites, with its verdict, and goes to the point’s author', () => {
    assert.deepEqual(point('A1').replies, [{ from: 'B', turn: 2, text: 'Accepted. The deposit is missing, and with it buying costs more at first.', verdict: 'accepted' }])
    assert.deepEqual(point('B1').replies.map((reply) => [reply.from, reply.verdict]), [['A', 'partly']])
    const reply = debate.turns[1][2].segments[0]
    assert.deepEqual([reply.kind, reply.id, reply.to, reply.verdict], ['reply', 'A2', 'A', 'rejected'])
  })

  test('only its author gives a point up, and “Withdrawn” from anyone else is no verdict', () => {
    assert.deepEqual(point('A2').replies.map((reply) => [reply.from, reply.turn, reply.verdict]), [['C', 2, 'rejected'], ['A', 3, 'withdrawn']])
    const withdrawal = debate.turns[2][0].segments[0]
    // The author's own word on its point goes to the panelist the point was put to.
    assert.deepEqual([withdrawal.id, withdrawal.to, withdrawal.verdict], ['A2', 'C', 'withdrawn'])
    const other = readDebate([REVIEW, said({ B: 'Re A1: Withdrawn.' })], PANEL)
    assert.equal(other.points[0].replies[0].verdict, null)
    // "Accepted" from the author, of a reply that had not accepted its point, gives the point up.
    const convinced = readDebate([REVIEW, REBUTTAL, said({ A: 'Re A2: Accepted. The table does give 3%.' })], PANEL)
    assert.equal(convinced.points[1].replies[1].verdict, 'withdrawn')
    // An author that argues on has not given it up.
    const argues = readDebate([REVIEW, REBUTTAL, said({ A: 'Re A2: The table is of rents, not of prices.' })], PANEL)
    assert.equal(argues.points[1].replies[1].verdict, null)
    assert.equal(pointState(argues.points[1]), 'rejected')
  })

  test('a message cannot reply to a point of its own turn, or to a number no point has', () => {
    const early = readDebate([said({ A: '@Panelist B: The deposit.', B: 'Re A1: Not accepted.' })], PANEL)
    assert.deepEqual(early.points[0].replies, [])
    const stray = early.turns[0][1].segments[0]
    assert.deepEqual([stray.kind, stray.id, stray.ids], ['reply', undefined, undefined])
    assert.equal(readDebate([REVIEW, said({ B: 'Re D4: Accepted.' })], PANEL).turns[1][0].segments[0].id, undefined)
  })

  test('a reply written the old way, to the panelist, is read as one when it can only be about one point', () => {
    const old = readDebate([REVIEW, said({ B: '@Panelist A: Conceded. The deposit is missing.', C: '@Panelist A: Not accepted. The 3% is in the table.' })], PANEL)
    assert.deepEqual(old.points.map((p) => p.id), ['A1', 'A2', 'B1'])
    assert.deepEqual(old.points[0].replies.map((reply) => [reply.from, reply.verdict]), [['B', 'accepted']])
    assert.deepEqual(old.points[1].replies.map((reply) => [reply.from, reply.verdict]), [['C', 'rejected']])
    assert.equal(old.turns[1][0].segments[0].kind, 'reply')
    // With no verdict in its first words it is a point of its own.
    const fresh = readDebate([REVIEW, said({ B: '@Panelist A: And you leave out the fees.' })], PANEL)
    assert.deepEqual(fresh.points.map((p) => p.id), ['A1', 'A2', 'B1', 'B2'])
    // With two points it could be about, the app does not guess.
    const two = readDebate([said({ A: '@Panelist B: The deposit.\n\n@Panelist B: The fees.' }), said({ B: '@Panelist A: Accepted.' })], PANEL)
    assert.deepEqual(two.points.map((p) => p.id), ['A1', 'A2', 'B1'])
  })

  test('a point put to oneself, or to a letter not on the panel, is text', () => {
    const odd = readDebate([said({ A: '@Panelist A: I stand by it.\n\n@Panelist Z: Who are you?\n\n@Panelist B: The deposit.' })], PANEL)
    assert.deepEqual(odd.points.map(({ id, to }) => [id, to]), [['A1', 'B']])
    assert.deepEqual(odd.turns[0][0].segments.map((segment) => segment.kind), ['text', 'text', 'point'])
  })

  test('a pass is one part of text, and the message says it passed', () => {
    const quiet = debate.turns[0][2]
    assert.equal(quiet.passed, true)
    assert.deepEqual(quiet.segments.map((segment) => segment.kind), ['text'])
    assert.equal(debate.turns[0][0].passed, false)
  })

  test('how a point stands, turn by turn', () => {
    // A1: put to B in turn 1, accepted in turn 2.
    assert.deepEqual([1, 2, 3].map((turn) => pointState(point('A1'), turn)), ['open', 'accepted', 'accepted'])
    // A2: not accepted in turn 2, given up by its author in turn 3.
    assert.deepEqual([1, 2, 3].map((turn) => pointState(point('A2'), turn)), ['open', 'rejected', 'withdrawn'])
    assert.deepEqual([1, 2, 3].map((turn) => pointState(point('B1'), turn)), ['open', 'partly', 'partly'])
    // C1: put to the whole panel in turn 2; one panelist accepted it in turn 3.
    assert.deepEqual([2, 3].map((turn) => pointState(point('C1'), turn)), ['open', 'accepted'])
  })

  test('a point with no reply is unanswered once its addressee has written again, and open until then', () => {
    const silent = readDebate([REVIEW, said({ A: 'Nothing to add.', B: 'Nothing to add.', C: 'Nothing to add.' })], PANEL)
    assert.deepEqual(silent.points[0].since, [2])
    assert.equal(pointState(silent.points[0]), 'unanswered')
    assert.equal(pointState(silent.points[0], 1), 'open')
    // A panelist that was stopped before it wrote, or that left the debate, has not failed to reply:
    // B, which A1 was put to, never wrote again.
    const cut = readDebate([REVIEW, said({ A: 'Nothing to add.', C: 'Nothing to add.' })], PANEL)
    assert.deepEqual(cut.points[0].since, [])
    assert.equal(pointState(cut.points[0]), 'open')
    // C wrote, and left A2 without a reply.
    assert.equal(pointState(cut.points[1]), 'unanswered')
    // A point of the last turn is open: no turn followed.
    assert.equal(pointState(readDebate([REVIEW], PANEL).points[0]), 'open')
    // A reply with no verdict the app can read is a reply all the same.
    const vague = readDebate([REVIEW, said({ B: 'Re A1: The deposit is in my second table.' })], PANEL)
    assert.equal(pointState(vague.points[0]), 'answered')
  })

  test('a verdict stands until another is given: a later reply without one argues on, and takes nothing back', () => {
    const on = readDebate(
      [REVIEW, said({ B: 'Re A1: Not accepted. The deposit is in my second table.' }), said({ A: 'Re A1: The second table is of rents.' }), said({ B: 'Re A1: Rents include the deposit here.' })],
      PANEL
    )
    assert.deepEqual(on.points[0].replies.map((reply) => [reply.from, reply.verdict]), [['B', 'rejected'], ['A', null], ['B', null]])
    assert.equal(pointState(on.points[0]), 'rejected')
    // The reply the state is read from is the one that gave the verdict, not the last one.
    assert.deepEqual([decidingReply(on.points[0])?.turn, decidingReply(on.points[0])?.verdict], [2, 'rejected'])
    // A new verdict replaces the old one.
    const turned = readDebate([REVIEW, said({ B: 'Re A1: Not accepted.' }), said({ A: 'Re A1: See the lease.' }), said({ B: 'Re A1: Accepted. The lease says so.' })], PANEL)
    assert.equal(pointState(turned.points[0]), 'accepted')
    assert.equal(decidingReply(turned.points[0])?.turn, 4)
    assert.equal(pointState(turned.points[0], 3), 'rejected')
    // Put to all: each panelist's last verdict counts, and the reply shown is one that gave the least accepting.
    const toAll = readDebate([said({ A: '@All: No one priced the move.' }), said({ B: 'Re A1: Not accepted. I priced it.', C: 'Re A1: Accepted.' }), said({ B: 'Re A1: It is in my table.' })], PANEL)
    assert.equal(pointState(toAll.points[0]), 'rejected')
    assert.deepEqual([decidingReply(toAll.points[0])?.from, decidingReply(toAll.points[0])?.turn], ['B', 2])
    // A point given up stays given up, whatever its author writes of it after, and is owed no reply.
    const after = readDebate([REVIEW, REBUTTAL, RESPONSE, said({ A: 'Re A2: Though the table is of rents.' })], PANEL)
    assert.equal(pointState(after.points[1]), 'withdrawn')
    assert.equal(decidingReply(after.points[1])?.turn, 3)
    assert.deepEqual(owedBy(after, 'C'), [])
    // The author's withdrawal decides, whatever was said before; no reply, no deciding one.
    assert.deepEqual([decidingReply(point('A2'))?.from, decidingReply(point('A2'))?.verdict], ['A', 'withdrawn'])
    assert.equal(decidingReply(readDebate([REVIEW], PANEL).points[0]), undefined)
  })

  test('why a point has no reply, in words', () => {
    const cut = readDebate([REVIEW, said({ A: 'Nothing to add.', C: 'Nothing to add.' })], PANEL)
    const [a1, a2] = cut.points
    // B has not written since A1 was put to it: nothing to say of that while a reply may still come…
    assert.equal(stateName('open'), 'No reply yet')
    assert.equal(noReplyWhy(a1, 'open', true, 'Codex'), '')
    // …and once none can, that it did not write again, which is not a refusal to reply.
    assert.equal(stateName('open', false), 'No reply')
    assert.equal(noReplyWhy(a1, 'open', false, 'Codex'), 'Codex did not write again before the turns ended.')
    assert.equal(noReplyWhy(a2, 'unanswered', false, 'Gemini'), 'Gemini wrote again without a reply the app could tie to this point.')
    const toAll = readDebate([said({ A: '@All: No one priced the move.' })], PANEL).points[0]
    assert.equal(noReplyWhy(toAll, 'open', false, 'the whole panel'), 'A point put to the whole panel is owed no reply.')
    assert.equal(noReplyWhy(a1, 'accepted', false, 'Codex'), '')
  })

  test('a point put to the whole panel takes the least accepting verdict, and is never unanswered', () => {
    const open = readDebate([said({ A: '@All: No one priced the move.' }), said({ B: 'Nothing to add.', C: 'Nothing to add.' })], PANEL)
    assert.equal(pointState(open.points[0]), 'open')
    assert.deepEqual(open.points[0].since, [])
    const split = readDebate([said({ A: '@All: No one priced the move.' }), said({ B: 'Re A1: Accepted.', C: 'Re A1: Not accepted. I priced it.' })], PANEL)
    assert.equal(pointState(split.points[0]), 'rejected')
    // How many replied, the author apart, since no single reply decides such a point.
    assert.equal(repliedTo(split.points[0]), 2)
    assert.equal(repliedTo(split.points[0], 1), 0)
    assert.equal(repliedTo(open.points[0]), 0)
    assert.deepEqual(split.turns[1].map((message) => message.segments[0].to), ['A', 'A'])
  })

  test('who owes a reply: the panelist a point was put to, until it answers or the author gives it up', () => {
    const afterReview = readDebate([REVIEW], PANEL)
    assert.deepEqual(owedBy(afterReview, 'A').map((p) => p.id), ['B1'])
    assert.deepEqual(owedBy(afterReview, 'B').map((p) => p.id), ['A1'])
    assert.deepEqual(owedBy(afterReview, 'C').map((p) => p.id), ['A2'])
    // After the rebuttals no one owes one: each point has its answer, and a point to all is owed by no one.
    const afterRebuttal = readDebate([REVIEW, REBUTTAL], PANEL)
    for (const label of PANEL) assert.deepEqual(owedBy(afterRebuttal, label), [], label)
    // An author that argues on is owed a second answer, and no third.
    const again = readDebate([REVIEW, REBUTTAL, said({ A: 'Re A2: The table is of rents, not of prices.' })], PANEL)
    assert.deepEqual(owedBy(again, 'C').map((p) => p.id), ['A2'])
    const twice = readDebate([REVIEW, REBUTTAL, said({ A: 'Re A2: The table is of rents.' }), said({ C: 'Re A2: Not accepted. Rents follow prices.' }), said({ A: 'Re A2: They do not.' })], PANEL)
    assert.deepEqual(owedBy(twice, 'C'), [])
    // A point left without a reply stays owed.
    const silent = readDebate([REVIEW, said({ B: 'Nothing to add.' })], PANEL)
    assert.deepEqual(owedBy(silent, 'B').map((p) => p.id), ['A1'])
  })

  test('what came back on a panelist’s points in a turn, and what was put to the whole panel', () => {
    assert.deepEqual(repliesTo(debate, 'A', 2).map(({ point: p, reply }) => [p.id, reply.from, reply.verdict]), [['A1', 'B', 'accepted'], ['A2', 'C', 'rejected']])
    assert.deepEqual(repliesTo(debate, 'A', 3), [])
    assert.deepEqual(repliesTo(debate, 'C', 3).map(({ point: p, reply }) => [p.id, reply.from]), [['C1', 'A']])
    assert.deepEqual(putToAll(debate, 'A', 2).map((p) => p.id), ['C1'])
    assert.deepEqual(putToAll(debate, 'C', 2), [])
  })

  test('the graph has an edge for every point raised by a turn, as it stood then', () => {
    assert.deepEqual(debateEdges(debate, 1), [
      { id: 'A1', from: 'A', to: 'B', turn: 1, state: 'open' },
      { id: 'A2', from: 'A', to: 'C', turn: 1, state: 'open' },
      { id: 'B1', from: 'B', to: 'A', turn: 1, state: 'open' }
    ])
    assert.deepEqual(debateEdges(debate).map((edge) => [edge.id, edge.to, edge.state]), [
      ['A1', 'B', 'accepted'],
      ['A2', 'C', 'withdrawn'],
      ['B1', 'A', 'partly'],
      ['C1', ALL, 'accepted']
    ])
    assert.deepEqual(debateEdges(readDebate([], PANEL)), [])
  })

  test('up to three points from one panelist to another have an arrow each; past that, those that stand alike share one', () => {
    const edge = (id: string, to: string, state: Parameters<typeof stateName>[0]) => ({ id, from: id[0], to, turn: 1, state })
    const few = [edge('A1', 'B', 'accepted'), edge('A2', 'B', 'accepted'), edge('A3', 'B', 'open'), edge('B1', 'A', 'rejected')]
    assert.deepEqual(strandsOf(few).map((strand) => [strand.from, strand.to, strand.state, strand.edges.map((e) => e.id)]), [
      ['A', 'B', 'accepted', ['A1']],
      ['A', 'B', 'accepted', ['A2']],
      ['A', 'B', 'open', ['A3']],
      ['B', 'A', 'rejected', ['B1']]
    ])
    const many = [...few, edge('A4', 'B', 'unanswered'), edge('A5', 'B', 'rejected'), edge('A6', ALL, 'open')]
    assert.deepEqual(strandsOf(many).map((strand) => [strand.from, strand.to, strand.state, strand.edges.map((e) => e.id)]), [
      // The most accepted first; a point with no reply yet and one left without are drawn alike, and share an arrow.
      ['A', 'B', 'accepted', ['A1', 'A2']],
      ['A', 'B', 'rejected', ['A5']],
      ['A', 'B', 'unanswered', ['A3', 'A4']],
      ['B', 'A', 'rejected', ['B1']],
      ['A', ALL, 'open', ['A6']]
    ])
    // Every point is on one arrow and one only.
    assert.equal(strandsOf(many).flatMap((strand) => strand.edges).length, many.length)
    assert.deepEqual(strandsOf([]), [])
    assert.equal(strandsOf(many, 5).length, many.length)
  })

  test('the panel reads each point with its number before it, and the rest as written', () => {
    assert.equal(
      numbered(debate.turns[0][0]),
      '[A1] @Panelist B: Your rent figure leaves out the deposit.\n\nWith it, buying costs more for six years.\n\n[A2] @Panelist C: A 3% rise in prices is not in any source you cite.'
    )
    assert.equal(numbered(debate.turns[1][2]), 'Re A2: Not accepted. The 3% is the ten-year average in the table I quote.\n\n[C1] @All: No one has priced the cost of moving again.')
    assert.equal(numbered(debate.turns[0][2]), 'Nothing to add.')
    // A number the model wrote itself gives way to the app's.
    assert.equal(numbered(readDebate([said({ B: '**[B7] @Panelist A —** the commute.' })], PANEL).turns[0][0]), '[B1] @Panelist A: the commute.')
  })

  test('every state has a name', () => {
    assert.deepEqual(
      (['accepted', 'partly', 'rejected', 'answered', 'withdrawn', 'unanswered', 'open'] as const).map((state) => stateName(state)),
      ['Accepted', 'Partly accepted', 'Not accepted', 'Replied', 'Withdrawn', 'No reply', 'No reply yet']
    )
  })
})

describe('the debate of a round (#148)', () => {
  const done = (text: string): AgentRun => ({ status: 'done', text }) as AgentRun
  const turn = (messages: Record<string, AgentRun>, closing?: true): DiscussionTurn => ({ panel: Object.keys(messages), agents: messages, ...(closing ? { closing } : {}) })
  const labels = { A: 'claude', B: 'codex', C: 'gemini' }

  test('reads the turns under the panel’s letters, without the closing statements or what was never finished', () => {
    const debate = debateOf({
      labels,
      discussion: [
        turn({ claude: done(REVIEW[0].text), codex: done(REVIEW[1].text), gemini: { ...done('@Panelist A: half a mess'), status: 'stopped' } }),
        turn({ claude: done(REBUTTAL[0].text), codex: done(REBUTTAL[1].text) }),
        turn({ claude: done('## Final answer\n@Panelist B: not a point here'), codex: done('## Final answer\nBuy.') }, true)
      ]
    })
    assert.deepEqual(debate.points.map((p) => p.id), ['A1', 'A2', 'B1'])
    assert.equal(debate.turns.length, 2)
    assert.deepEqual(debate.turns[0].map((message) => message.label), ['A', 'B'])
    // C was stopped before it finished its message and wrote nothing after: it has not failed to reply to A2.
    assert.equal(pointState(debate.points[1]), 'open')
    assert.equal(pointState(debate.points[2]), 'partly')
  })

  test('a turn is at work while a panelist is still writing it', () => {
    const writing = { ...done(''), status: 'running' } as AgentRun
    assert.equal(turnAtWork({ discussion: [turn({ claude: done('x'), codex: writing })] }), true)
    assert.equal(turnAtWork({ discussion: [turn({ claude: done('x'), codex: { ...writing, status: 'queued' } })] }), true)
    assert.equal(turnAtWork({ discussion: [turn({ claude: done('x'), codex: { ...writing, status: 'stopped' } })] }), false)
    // The closing statements are not a turn of the debate.
    assert.equal(turnAtWork({ discussion: [turn({ claude: done('x') }), turn({ claude: writing }, true)] }), false)
    assert.equal(turnAtWork({}), false)
  })

  test('a round with no debate has no points', () => {
    assert.deepEqual(debateOf({ labels }), { points: [], turns: [] })
  })
})
