import { CONSENSUS_LEVELS } from '../shared/consensus'
import { ALL, numbered, owedBy, putToAll, repliesTo, type DebatePoint, type DebateRead } from '../shared/debate'
import { PASS_LINE, changedAnswer, passed, splitReply } from '../shared/discussion'
import type { AdminReport, ConsensusPoint, ConsensusRating, DiscussionEnd, EstimateQuantity, Hearing, MatrixFactor } from '../shared/types'

/**
 * The question each panelist receives. Only the format is fixed, never the content.
 * `report`: the answer is saved as a file (see reports.ts), so it is asked for at full length.
 * `files`: the paths of the files attached to the question, which the panelist may read.
 */
export function panelistPrompt(
  question: string,
  research: boolean,
  askForRanking: boolean,
  inFolder = false,
  report = false,
  files: string[] = []
): string {
  return `${question.trim()}\n\n---\n${panelistGuidance(research, askForRanking, inFolder, report, files).join('\n')}`
}

/**
 * How a panelist is asked to answer: the format, and what it may read and use. `forAnswer` false: for a
 * message in a debate (#146), which is not an answer, so only what it may read and use.
 */
function panelistGuidance(research: boolean, askForRanking: boolean, inFolder: boolean, report: boolean, files: string[], forAnswer = true): string[] {
  const guidance: string[] = []
  if (files.length > 0) {
    // Copies the app keeps for this panel (see attachments.ts), named by their full paths.
    const one = files.length === 1
    guidance.push(
      `${one ? 'This file is' : 'These files are'} attached to the question:\n${files.map((file) => `- ${file}`).join('\n')}\nRead ${one ? 'it' : 'them'} before you answer, with read-only commands if that is how you read files. ${one ? 'It is a copy' : 'They are copies'} made for this question: do not change, create or delete anything, and do not run anything else.`
    )
  }
  if (inFolder) {
    guidance.push(
      'You are running in the folder this question is about. Look at its files as needed to answer: you may list, read and search them, with read-only commands if that is how you read files. Do not change, create or delete anything, and do not run anything else.'
    )
  }
  if (report) {
    // The app saves the reply; the agent has no way to write a file, and must not look for one.
    guidance.push(
      'Write your answer as a detailed report that can be read on its own: it will be saved as a document. Open with a short summary of your answer, then set out your reasoning at full length, with the evidence and the assumptions behind each point. Do not create or save any file yourself: your reply is the report.'
    )
  }
  if (askForRanking && forAnswer) {
    guidance.push(
      report
        ? 'If the question involves several factors, options or considerations, present them near the top as a numbered list ordered from most to least important, with a short explanation for each. Treat each in detail in the sections that follow, then add any important caveats.'
        : 'If the question involves several factors, options or considerations, present them as a numbered list ordered from most to least important, with a short explanation for each, then add any important caveats.'
    )
  }
  // Read by the app as an 80% range (see src/shared/estimates.ts).
  if (forAnswer) guidance.push(
    'If the question asks for numbers (speeds, times, costs, sizes, probabilities), give each as a low, a most likely and a high value, so that the true value would fall below your low only about one time in ten, and above your high about one time in ten. Collect them in a table with their units and the assumptions they rest on. If you cannot estimate a number, say so instead of guessing.'
  )
  guidance.push(
    research
      ? 'You may search the web to check facts. Cite the sources you rely on as inline Markdown links.'
      : inFolder || files.length > 0
        ? 'Do not browse the web.'
        : 'Answer from your own knowledge. Do not use tools, browse, or run commands.'
  )
  guidance.push(forAnswer ? 'Do not ask clarifying questions; state any assumptions and answer directly. Write in Markdown.' : 'Do not ask clarifying questions. Write in Markdown.')
  return guidance
}

/** An earlier round, as one panelist answering a follow-up is given it. */
export interface HeardRound {
  question: string
  /** The panelist was asked this question. */
  asked: boolean
  /**
   * The answers the panelist may see, by anonymous label: its own, and with `all` hearing every
   * other panelist's. `own` marks its own; null text: asked, but it gave no answer.
   */
  answers: { label: string; own: boolean; text: string | null }[]
}

/** The earlier rounds, as one panelist may hear them: with every panelist's answers, or with its own only. */
function earlierRounds(earlier: HeardRound[], hearing: Hearing): string {
  const all = hearing === 'all'
  const rounds = earlier.map((round, i) => {
    const parts = [`<question>\n${round.question.trim()}\n</question>`]
    if (all) {
      if (!round.asked) parts.push('(You were not asked this question.)')
      for (const answer of round.answers) {
        const from = `Panelist ${answer.label}${answer.own ? ', you' : ''}`
        if (answer.text) parts.push(`<answer from="${from}">\n${answer.text.trim()}\n</answer>`)
        else if (answer.own) parts.push(`<answer from="${from}">\n(You gave no answer to this question.)\n</answer>`)
      }
      if (!round.answers.some((answer) => answer.text)) parts.push('(No panelist answered this question.)')
    } else {
      const own = round.answers.find((answer) => answer.own)?.text
      const text = !round.asked ? '(You were not asked this question.)' : own ? own.trim() : '(You gave no answer to this question.)'
      parts.push(`<your-answer>\n${text}\n</your-answer>`)
    }
    return `<round number="${i + 1}">\n${parts.join('\n')}\n</round>`
  })
  return `<earlier-rounds>\n${rounds.join('\n')}\n</earlier-rounds>`
}

/**
 * A follow-up question, as one panelist receives it: the earlier rounds it may hear, then the
 * question. The question comes first as well, so the CLIs' session files, which the app tells
 * apart by the start of the first message (transcripts.ts), differ from round to round.
 */
export function followUpPrompt(
  question: string,
  hearing: Hearing,
  label: string,
  earlier: HeardRound[],
  options: { research: boolean; askForRanking: boolean; inFolder?: boolean; files?: string[] }
): string {
  const all = hearing === 'all'
  const intro = all
    ? `This is a follow-up. You are Panelist ${label}, one of several experts on a panel; the panelists are known by letters only. Below are the questions the panel has been asked so far, with every panelist's answers, yours included. Weigh what the others said: say where you agree or disagree and why, and change your view where their arguments convince you, but answer in your own right.`
    : `This is a follow-up. You are one of several experts on a panel. Below are the questions the panel has been asked so far, with your own answers to them. The other experts' answers are not shown to you.`
  const guidance = panelistGuidance(options.research, options.askForRanking, !!options.inFolder, false, options.files ?? [])
  return `Follow-up question: ${question.trim()}

${intro}

${earlierRounds(earlier, hearing)}

Now answer the follow-up question:

${question.trim()}

---
${guidance.join('\n')}`
}

/** A panelist's latest answer, as the others read it in a round of discussion. `own`: the reader's own. */
export interface DiscussionAnswer {
  label: string
  own: boolean
  text: string
}

/**
 * One round of a panel's discussion, as one panelist receives it: every panelist's latest answer, its
 * own included, to reply to, then its answer to give again. For a follow-up, the earlier rounds come
 * too, as the follow-up's hearing says. The prompt opens with the round and the panelist's letter, so
 * the CLIs' session files, which the app tells apart by the start of the first message
 * (transcripts.ts), differ from seat to seat and from round to round. The reply ends with a line
 * saying whether the answer changed, which the app reads (src/shared/discussion.ts) to end a
 * discussion that has settled.
 *
 * Two things in it come from the first long discussion run with real models (#136): seven panelists,
 * three rounds, every reply saying its answer had changed, most of them in the last round with their
 * ranking as it was, and every answer about a fifth longer each round. So "changed" is spelled out as a
 * change to what the panelist concludes, and the revised answer is held to the length of the opening
 * answer (`keep`, from `lengthToKeep`): a range, and said of the revised answer by itself. Given a
 * length without that, GPT-6.2-Sol fitted its whole reply into it from the second round on, which cut
 * its answer to 0.57 of what it was; asked to make room for each point added, models cut too. The
 * answers a panelist reads are kept within `DISCUSSION_ANSWERS_BUDGET` (`answersAtLength`).
 */
export function discussionPrompt(
  question: string,
  label: string,
  turn: number,
  rounds: number,
  answers: DiscussionAnswer[],
  options: {
    research: boolean
    askForRanking: boolean
    inFolder?: boolean
    files?: string[]
    earlier?: HeardRound[]
    hearing?: Hearing
    /** The length to hold the revised answer to, as `lengthToKeep` gives it for this panelist's opening answer. */
    keep?: string
  }
): string {
  const earlier = options.earlier ?? []
  const before =
    turn === 1
      ? 'Each panelist first answered the question on its own, without seeing the others.'
      : `The panel has discussed the question for ${turn - 1} round${turn === 2 ? '' : 's'} already, and these answers are where each panelist stands now.`
  const meeting =
    earlier.length === 0
      ? ''
      : `The panel was asked other questions before this one. Here they are, with ${options.hearing === 'all' ? "every panelist's final answers" : 'your own final answers'} to them:

${earlierRounds(earlier, options.hearing ?? 'own')}

`
  const fitted = answersAtLength(answers, DISCUSSION_ANSWERS_BUDGET)
  const blocks = answers
    .map((answer, i) => `<answer from="Panelist ${answer.label}${answer.own ? ', you' : ''}">\n${fitted.texts[i]}\n</answer>`)
    .join('\n')
  const length = options.keep ? `as long as your first answer was: ${options.keep}` : 'as long as your first answer was'
  // The letter to name in the example: another panelist's, not the reader's own.
  const example = answers.find((answer) => !answer.own)?.label ?? (label === 'A' ? 'B' : 'A')
  const guidance = panelistGuidance(options.research, options.askForRanking, !!options.inFolder, false, options.files ?? [])
  return `Panel discussion, round ${turn} of ${rounds}. You are Panelist ${label}. The question: ${question.trim()}

You are one of ${answers.length} experts on a panel answering this question; the panelists are known by letters only. ${before} Below is every panelist's latest answer, yours included.${fitted.note ? ` ${fitted.note}` : ''}

Discuss them as a member of a panel of experts would:
- Say where you agree and where you disagree with the others, and why. Refer to them by letter and always in full, as "Panelist ${example}", never by the letter alone.
- Check their reasoning and your own for errors, gaps and claims without support.
- Change your view where another panelist's argument convinces you, and say whose argument it was. Keep your view where you have good reason to, and give the reason. Do not agree only to agree, nor hold on only to be consistent.

${meeting}<question>
${question.trim()}
</question>

<answers>
${blocks}
</answers>

Reply in two parts. Under the heading "## Discussion", give your response to the other panelists. Under the heading "## Revised answer", answer the question again in full, whether or not your answer changed, so that it can be read on its own without the rest of this discussion. Keep the form of your answer above. The revised answer by itself, not counting your response to the other panelists, should be ${length}.

End your reply with one line on its own, "Changed my answer: yes" or "Changed my answer: no". Say yes only if what you conclude changed in this round: your recommendation or verdict, your ranking (an item added, dropped or moved), or a number you gave. Say no if your conclusions stand and you only added detail, took up a supporting point or reworded.

---
${guidance.join('\n')}`
}

/**
 * The most the answers in one discussion prompt may take, in bytes. A panel's latest replies are far
 * below it: seven of them were 110 KB after three rounds. It is there for a long discussion whose
 * answers keep growing all the same, since a terminal is given the prompt as one CLI argument (1 MB at
 * most on macOS, with everything else on the command line) and the models' context is not endless.
 */
export const DISCUSSION_ANSWERS_BUDGET = 300_000

/** A text cut to at most `max` bytes, at a line where it can, with a note that the rest is left out. */
function cutToBytes(text: string, max: number): string {
  const bytes = byteLength(text)
  if (bytes <= max) return text
  const note = '\n\n(The rest is left out for length.)'
  let cut = text.slice(0, Math.max(0, Math.floor((text.length * Math.max(0, max - byteLength(note))) / bytes)))
  const line = cut.lastIndexOf('\n')
  if (line > cut.length * 0.7) cut = cut.slice(0, line)
  return cut.trimEnd() + note
}

/**
 * The answers one panelist reads in a round of discussion, within `budget` bytes. Whole while they fit.
 * Past that, every other panelist's reply is given as its revised answer alone, without its response
 * to the others; the reader's own reply stays whole. If that is still too long, each answer is cut to
 * an equal share. `note` says what was done, for the prompt; '' when nothing was.
 */
export function answersAtLength(answers: DiscussionAnswer[], budget: number): { texts: string[]; note: string } {
  const size = (texts: string[]) => texts.reduce((sum, text) => sum + byteLength(text), 0)
  let texts = answers.map((answer) => answer.text.trim())
  if (size(texts) <= budget) return { texts, note: '' }
  texts = answers.map((answer, i) => (answer.own ? texts[i] : (splitReply(answer.text).revised ?? texts[i])))
  let note = "For length, the other panelists' replies are given as their revised answers alone, without what they said to each other."
  if (size(texts) > budget) {
    const share = Math.floor(budget / Math.max(1, answers.length))
    texts = texts.map((text) => cutToBytes(text, share))
    note = `${note} Answers that were still too long are cut short.`
  }
  return { texts, note }
}

/**
 * The most a debate's messages may take in one prompt, in bytes, and the most one of them may. They are
 * asked to be short, so a debate stays far below this; it is there for a long debate (up to
 * MAX_DISCUSS_ROUNDS turns) and for a model that writes at length all the same. Past it the oldest
 * turns are left out; the last two are always given.
 */
export const DEBATE_TALK_BUDGET = 200_000
const DEBATE_MESSAGE_MAX = 8_000

/** The first turn (from 0) of a debate that still fits in `budget` bytes, counted back from the last one; the last two always do. */
function firstTurnKept(sizes: number[], budget: number): number {
  let from = sizes.length
  let used = 0
  while (from > 0 && (sizes.length - from < 2 || used + sizes[from - 1] <= budget)) {
    used += sizes[from - 1]
    from--
  }
  return from
}

/**
 * The debate so far as a panelist reads it, within `budget` bytes: each turn's messages under their
 * letters, every point with the number the app gave it (#148, `numbered`), so that a reply can cite
 * it. `own`: the reader's letter. '' before the first turn.
 */
export function debateTalk(debate: DebateRead, own?: string, budget = DEBATE_TALK_BUDGET): string {
  if (debate.turns.length === 0) return ''
  const blocks = debate.turns.map((messages, i) => {
    const said = messages.map(
      (message) => `<message from="Panelist ${message.label}${message.label === own ? ', you' : ''}">\n${cutToBytes(numbered(message), DEBATE_MESSAGE_MAX)}\n</message>`
    )
    return `<turn number="${i + 1}">\n${said.join('\n')}\n</turn>`
  })
  const from = firstTurnKept(blocks.map(byteLength), budget)
  const left = from === 0 ? [] : [`(${from === 1 ? 'Turn 1 is' : `Turns 1 to ${from} are`} left out for length.)`]
  return `<debate>\n${[...left, ...blocks.slice(from)].join('\n')}\n</debate>`
}

/** The opening answers a panelist reads in a debate, within `budget` bytes: whole while they fit, else the long ones cut to an equal share. */
function openingsAtLength(answers: DiscussionAnswer[], budget: number): { texts: string[]; note: string } {
  const texts = answers.map((answer) => answer.text.trim())
  if (texts.reduce((sum, text) => sum + byteLength(text), 0) <= budget) return { texts, note: '' }
  const share = Math.floor(budget / Math.max(1, answers.length))
  return { texts: texts.map((text) => cutToBytes(text, share)), note: ' For length, the longest of them are cut short.' }
}

/** What the prompts of a debate share: who asks, what the panelist may read, and the earlier rounds of a follow-up. */
interface DebateOptions {
  research: boolean
  askForRanking: boolean
  inFolder?: boolean
  files?: string[]
  earlier?: HeardRound[]
  hearing?: Hearing
}

/** The earlier questions of the meeting, for a follow-up's debate; '' for the panel's own question. */
function meetingSoFar(options: DebateOptions): string {
  const earlier = options.earlier ?? []
  if (earlier.length === 0) return ''
  return `The panel was asked other questions before this one. Here they are, with ${options.hearing === 'all' ? "every panelist's final answers" : 'your own final answers'} to them:

${earlierRounds(earlier, options.hearing ?? 'own')}

`
}

/** The question, the opening answers and the debate so far, as every prompt of a debate ends. */
function debateRecord(question: string, openings: DiscussionAnswer[], talk: DebateRead, options: DebateOptions): { record: string; note: string } {
  const fitted = openingsAtLength(openings, DISCUSSION_ANSWERS_BUDGET)
  const blocks = openings.map((answer, i) => `<answer from="Panelist ${answer.label}${answer.own ? ', you' : ''}">\n${fitted.texts[i]}\n</answer>`).join('\n')
  const debate = debateTalk(
    talk,
    openings.find((answer) => answer.own)?.label
  )
  return {
    note: fitted.note,
    record: `${meetingSoFar(options)}<question>
${question.trim()}
</question>

<opening-answers>
${blocks}
</opening-answers>${debate ? `\n\n${debate}` : ''}`
  }
}

/** A text on one line, cut to about `max` characters: for the lists of points a panelist is handed. */
function excerpt(text: string, max = 400): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length <= max ? line : `${line.slice(0, max).trimEnd()} …`
}

/** A point a panelist owes a reply to, as its list gives it: the point, or what its author answered to the panelist's first reply. */
function owedLine(point: DebatePoint, label: string): string {
  const mine = [...point.replies].reverse().find((reply) => reply.from === label)
  const theirs = [...point.replies].reverse().find((reply) => reply.from === point.from)
  return mine && theirs
    ? `- [${point.id}] from Panelist ${point.from}. You replied in turn ${mine.turn}, and Panelist ${point.from} answered in turn ${theirs.turn}: ${excerpt(theirs.text)}`
    : `- [${point.id}] from Panelist ${point.from}, turn ${point.turn}: ${excerpt(point.text)}`
}

/**
 * What a panelist is handed with a turn of a debate (#148): the points it owes a reply to, what came
 * back on its own points in the last turn, and the points put to the whole panel in it. The debate
 * above them holds every message, and every panelist reads it all: the lists only say which points
 * are this panelist's to answer.
 */
function turnLists(debate: DebateRead, label: string): string {
  const held = debate.turns.length
  const back = repliesTo(debate, label, held)
  const toAll = putToAll(debate, label, held)
  const list = (lines: string[]): string => (lines.length ? lines.join('\n') : '- None.')
  return `<your-turn>
Points you owe a reply to:
${list(owedBy(debate, label).map((point) => owedLine(point, label)))}

Replies to your points in turn ${held}:
${list(
  back.map(({ point, reply }) => `- [${point.id}], which you put to ${point.to === ALL ? 'the whole panel' : `Panelist ${point.to}`}. Panelist ${reply.from} replied: ${excerpt(reply.text)}`)
)}${
    toAll.length
      ? `

Points put to the whole panel in turn ${held}, which no one owes a reply to:
${toAll.map((point) => `- [${point.id}] from Panelist ${point.from}: ${excerpt(point.text)}`).join('\n')}`
      : ''
  }
</your-turn>`
}

/**
 * One turn of a panel's debate (#146), as one panelist receives it: every panelist's opening answer, its
 * own included, and every message so far, to write one short message on. Nobody answers the question
 * again, which is what pulled answers together round by round, and a point is accepted for a reason,
 * never for the number who disagree.
 *
 * The debate runs as a paper's reviews and rebuttals do (#148). Each point is put to one panelist
 * ("@Panelist B:") or to all ("@All:"), and the app numbers it after its author's letter (B1, B2, …).
 * The panelist it is put to owes it a reply, which cites the number and opens with a verdict
 * ("Re B1: Not accepted."); the author may answer that once, or withdraw the point. Every panelist
 * still reads every message: whom a point is put to decides who owes the reply, not who reads it.
 * `debate`: the turns before this one, as the app reads them (`debateOf`).
 *
 * Like the discussion's, the prompt opens with the turn and the panelist's letter, which is how the
 * CLIs' session files are told apart (transcripts.ts).
 */
export function debatePrompt(
  question: string,
  label: string,
  turn: number,
  turns: number,
  openings: DiscussionAnswer[],
  debate: DebateRead,
  options: DebateOptions
): string {
  const held = debate.turns.length
  const first = held === 0
  const last = turn >= turns
  // The letter to name in the examples: another panelist's, not the reader's own.
  const example = openings.find((answer) => !answer.own)?.label ?? (label === 'A' ? 'B' : 'A')
  // The numbers to name in them: a point this panelist owes a reply to, and one of its own that has a reply.
  // Where there is none, no number is named: one made up could be a point's, and be taken for an instruction.
  const theirs = owedBy(debate, label)[0]?.id
  const mine = repliesTo(debate, label, held)[0]?.point.id
  const canCheck = options.research || !!options.inFolder || (options.files?.length ?? 0) > 0
  const { record, note } = debateRecord(question, openings, debate, options)
  const guidance = panelistGuidance(options.research, options.askForRanking, !!options.inFolder, false, options.files ?? [], false)
  const points = [
    ...(first
      ? []
      : [
          `First reply to every point you owe a reply to: they are listed at the end, under "Points you owe a reply to". Give each reply a paragraph of its own that starts with "Re" and the point's number${theirs ? ` ("Re ${theirs}:")` : ''}, then your verdict as its first words, "Accepted.", "Partly accepted." or "Not accepted.", then the reason: what the point changes in your answer, or why it does not hold.`,
          `Then read the replies to your own points, listed under "Replies to your points". Where a reply shows your point wrong, withdraw it${mine ? ` ("Re ${mine}: Withdrawn.").` : ': "Re", its number, then "Withdrawn."'} Where it does not, you may answer the reply once${mine ? ` ("Re ${mine}: …")` : ''}, and only with an argument or evidence not yet given. Otherwise leave it: the point stands as a disagreement, and you will name it in your closing statement.`
        ]),
    `${first ? 'Raise the' : 'Then raise the new'} points that matter most to the answer, three at most. Pick where another panelist's ${first ? 'answer' : 'answer or message'} differs from yours in what it concludes (its recommendation, its ranking, a number), or where its reasoning has an error, a gap or a claim without support. Say nothing about what you agree with.`,
    `Put each point to one panelist, in a paragraph of its own that starts with "@Panelist ${example}:". If a point concerns several panelists, put it to the one who made the claim most plainly; if it concerns every other panelist's answer, start it with "@All:" instead. Do not number your points: the app numbers them after your letter (${label}1, ${label}2, …), and the panel cites them by those numbers.`,
    ...(first
      ? []
      : [
          'You may also reply to a point put to another panelist ("Re" and its number), when you can add an argument or evidence that neither of the two has given. A point put to the whole panel is owed no reply: reply to one only if you do not accept it, or if it changes your answer.'
        ]),
    `Accept a point only for a reason you can name: the argument or the evidence that shows your reasoning wrong. That other panelists disagree with you, or how many do, is not a reason: panelists can share a mistake. Equally, do not hold on to what you cannot defend: if you have no answer to a point, accept it.${first ? '' : ' Withdraw a point of yours on the same terms.'}`,
    ...(canCheck ? ['Where a point turns on a fact that can be checked, check it and say what you found, with the source.'] : []),
    ...(last
      ? [`This is the ${turns === 1 ? 'only' : 'last'} turn of the debate: a point you raise now can be answered only in a closing statement, so raise one only if the answer turns on it.`]
      : []),
    first
      ? 'Keep it short: a few sentences a point, and about 200 words at most in all, unless a calculation or a quoted source needs more.'
      : 'Keep it short: a few sentences a reply or a point, and about 250 words at most in all, unless the replies you owe, a calculation or a quoted source need more.'
  ]
  // How to say it (#149). A review gives the debate its form, and would give it a review's voice too:
  // stiff, hedged and in the third person. The panelists are asked to argue as people do, and kept to
  // the marks the app reads, to the argument, and to the confidence they have.
  const voice = [
    `Speak to the panelist as "you", in your own voice, and lead with the claim, in short sentences. Say straight out what you think is wrong and where it breaks${first ? ', and' : '. When a point put to you is right, say so as plainly, and'} be as plain about what you do not know.`,
    'Make each point one the panel can picture or check: a number, a worked case, a comparison, a question the claim cannot answer. A dry remark is welcome where it makes the point faster.',
    'Aim at the argument, never at the panelist: no mockery, no flattery, no thanks, and no summary of what was said. Lively is not louder: claim no more certainty than you have, and cut any line that adds colour without an argument.',
    first
      ? `The mark that opens a point stays exactly as asked ("@Panelist ${example}:" or "@All:"). What follows it is yours.`
      : `The marks stay exactly as asked: "@Panelist ${example}:" or "@All:" to open a point, "Re" and the number to open a reply, then the verdict, word for word as given above. What follows them is yours.`
  ]
  return `Panel debate, turn ${turn} of at most ${turns}. You are Panelist ${label}. The question: ${question.trim()}

You are one of ${openings.length} experts on a panel debating this question; the panelists are known by letters only. Each panelist first answered the question on its own, without seeing the others. Below are those opening answers, yours included${first ? '' : ', and then the debate so far'}.${note}

The debate runs as the review of a paper does. Each panelist is the author of its own answer and a reviewer of the others': a reviewer puts points to an author, the author replies to each one, accepting it or not and saying why, and the reviewer may answer that reply once. Every panelist reads every message, whoever it is put to. Do not answer the question again and do not restate your answer: when the debate is over, each panelist gives its revised answer once, in a closing statement. In each turn every panelist writes at the same time, so a point put in one turn is replied to in the next${first ? '; no one has put a point to you yet' : ''}.

Write one short message to the panel:
${points.map((point) => `- ${point}`).join('\n')}

Say it as you would to colleagues across a table. The review gives the debate its form, not its voice:
${voice.map((line) => `- ${line}`).join('\n')}

If ${first ? 'you have no point to raise' : 'you owe no reply, no reply to your points calls for an answer and you have no new point to raise'}, reply with the single line "${PASS_LINE}" and nothing else. The debate ends once every panelist does.

${record}${first ? '' : `\n\n${turnLists(debate, label)}`}

---
${guidance.join('\n')}`
}

/**
 * The closing statement of a debate, as one panelist is asked for it: its final answer, given once, at
 * the same time as the others' and unseen by them. It is written as its opening answer with the changes
 * the debate gave a reason for, each with the panelist and the argument that caused it, so an answer
 * moves for a reason and not toward the room. The reasons come first and the answer last, where it runs
 * to the end (`splitClosing`). `keep`: the length to hold the final answer to (`lengthToKeep`). It is
 * the revised paper with its list of changes (#148): the changes cite the points by their numbers, and
 * a point the panelist never replied to, having had no turn left or having passed it over, is handed
 * to it once more, to be weighed now.
 */
export function closingPrompt(
  question: string,
  label: string,
  openings: DiscussionAnswer[],
  debate: DebateRead,
  options: DebateOptions & { keep?: string }
): string {
  const held = debate.turns.length
  const { record, note } = debateRecord(question, openings, debate, options)
  // The number to name in the example: a point put to this panelist, where there is one.
  const cited = debate.points.find((point) => point.to === label)?.id ?? `${openings.find((answer) => !answer.own)?.label ?? (label === 'A' ? 'B' : 'A')}1`
  const owed = owedBy(debate, label)
  const open = owed.length
    ? `

<not-replied-to>
You have not replied to ${owed.length === 1 ? 'this point' : 'these points'} put to you. Weigh ${owed.length === 1 ? 'it' : 'each'} now as you would in a reply, and say what you made of it under "What changed" or "Still disputed":
${owed.map((point) => owedLine(point, label)).join('\n')}
</not-replied-to>`
    : ''
  const length = options.keep ? `as long as your opening answer was: ${options.keep}` : 'as long as your opening answer was'
  const guidance = panelistGuidance(options.research, options.askForRanking, !!options.inFolder, false, options.files ?? [])
  return `Panel debate, closing statement. You are Panelist ${label}. The question: ${question.trim()}

You are one of ${openings.length} experts on a panel that has debated this question for ${held} turn${held === 1 ? '' : 's'}, as the review of a paper runs: the panelists put points to each other's answers and replied to them. The panelists are known by letters only, and each point has a number after its author's letter ([A1], [A2], …). Below are every panelist's opening answer, yours included, and then the whole debate.${note} The debate is over. Give your revised answer now, as your final answer: every panelist does so at the same time, and none sees another's closing statement.

Start from your own opening answer, and change only what the debate gave you a reason to change:
- A reason is an argument or a piece of evidence from the debate that shows part of your answer wrong or incomplete. That other panelists disagree with you, or how many do, is not a reason: panelists can share a mistake.
- Where you accepted a point, in whole or in part, or had no answer to one, change your answer to match. Do not keep what you could not defend.
- Take up a point another panelist made only if you now hold it yourself.

Reply in three parts, in this order.
Under the heading "## What changed", list each change from your opening answer in one line: what changed, and the panelist, the point's number where it has one ("${cited}") and the argument that made you change it. If nothing changed, write "Nothing changed."
Under the heading "## Still disputed", list each point on which you still disagree with another panelist in one line: the point, with its number where it has one, the panelist, and why you hold your view. If there is none, write "Nothing."
Under the heading "## Final answer", answer the question in full, so that it can be read on its own without the debate. Keep the form of your opening answer. The final answer by itself, not counting the two lists before it, should be ${length}.

End your reply with one line on its own, "Changed my answer: yes" or "Changed my answer: no". Say yes only if what you conclude changed from your opening answer: your recommendation or verdict, your ranking (an item added, dropped or moved), or a number you gave. Say no if your conclusions stand and you only added detail, took up a supporting point or reworded.

${record}${open}

---
${guidance.join('\n')}`
}

/** A discussion, as the administrator is given it: each round's replies by label, and how it ended. */
export interface DiscussionHeld {
  /** Each round held, in order: the replies given in it. In a debate: each turn's messages, every point with its number (`numbered`). */
  turns: { label: string; text: string }[][]
  /** Rounds asked for. In a debate: the most turns it could take. */
  rounds: number
  /** Why it stopped early, if it did. */
  end?: DiscussionEnd
  /** It was held as a debate (#146). */
  style?: 'debate'
  /** A debate's closing statements, as far as they were given; none, when they were asked for and no panelist gave one. Missing: the debate never came to them. */
  closing?: { label: string; text: string }[]
}

/**
 * For a follow-up, what the administrator, chairing the panel, is told of the meeting so far:
 * the earlier questions and its own summaries of them, and what the panelists heard.
 */
export interface MeetingSoFar {
  earlier: { question: string; summary: string | null }[]
  hearing: Hearing
}

/** Why a discussion stopped early, as the administrator is told it. '' when it ran every round asked for. */
function discussionEndSentence(discussion: DiscussionHeld): string {
  const held = discussion.turns.length
  if (discussion.end === 'settled') return ` It ended after round ${held} of the ${discussion.rounds} planned, because no panelist changed its answer in that round.`
  if (discussion.end === 'summarized') return ` It was cut short in round ${held}, when the user asked for your summary; a panelist with no reply in that round was stopped before replying.`
  if (discussion.end === 'too-few') return ` It stopped after round ${held}, with fewer than two panelists left to discuss.`
  if (discussion.end === 'stopped') return ` It was stopped in round ${held}, when the user stopped every panelist; a panelist with no reply in that round was stopped before replying.`
  return ''
}

/**
 * How much of the panel's answers the administrator's prompt may hold, in bytes: the opening answers
 * and the discussion together. A long discussion (up to MAX_DISCUSS_ROUNDS rounds, #131) would otherwise
 * outgrow one message: in a terminal the prompt is the CLI's argument, and macOS limits a program's
 * arguments to 1 MB, and the models' context is smaller still. Past it the middle rounds of the
 * discussion are shortened (`talkAtLength`); the discussion always keeps at least `MIN_TALK_BUDGET`.
 */
export const ADMIN_ANSWERS_BUDGET = 500_000
const MIN_TALK_BUDGET = 120_000

/** A text's length in bytes, as the CLI receives it (UTF-8). */
function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/** A reply's response to the other panelists: what it wrote before its revised answer (the first 1,500 characters when it set no heading). */
function responsePart(text: string): string {
  const at = text.search(/^#{1,6}\s*Revised answer\b/im)
  const part = at > 0 ? text.slice(0, at) : text.slice(0, 1500)
  return part.replace(/^#{1,6}\s*Discussion\s*$/im, '').trim() + (at > 0 || text.length <= 1500 ? '' : ' …')
}

/** A reply's last line, as the panelist gave it: whether its answer changed. */
function changedLine(text: string): string {
  const changed = changedAnswer(text)
  return changed === null ? '(It did not say whether its answer changed.)' : `Changed my answer: ${changed ? 'yes' : 'no'}`
}

/**
 * The discussion as the administrator reads it, within `budget` bytes. Each round is given in full while
 * it fits. Past that the middle rounds are shortened, the oldest first: to each reply's response to the
 * others, without its revised answer; then to whether each panelist changed its answer; then left out.
 * The last round, which holds every final answer, is always given in full.
 */
function talkAtLength(turns: { label: string; text: string }[][], labels: string[], budget: number): string {
  type Depth = 'full' | 'response' | 'change' | 'out'
  const depth: Depth[] = turns.map(() => 'full')
  const round = (replies: { label: string; text: string }[], i: number): string => {
    const missing = labels.filter((label) => !replies.some((reply) => reply.label === label))
    const what =
      i === 0
        ? `Each panelist read the others' opening answers, replied to them under "Discussion" and answered the question again under "Revised answer".`
        : `Each panelist read the others' replies in round ${i}, then replied again in the same way.`
    const shortened =
      depth[i] === 'response'
        ? "Shortened for length: each reply's response to the others, without its revised answer. The last round has every panelist's final answer."
        : depth[i] === 'change'
          ? 'Shortened for length: whether each panelist changed its answer.'
          : ''
    const body =
      depth[i] === 'change'
        ? [replies.map((reply) => `- Panelist ${reply.label}: ${changedLine(reply.text)}`).join('\n')]
        : replies.map((reply) =>
            depth[i] === 'response'
              ? `### Panelist ${reply.label}\n\n${responsePart(reply.text)}\n\n${changedLine(reply.text)}`
              : `### Panelist ${reply.label}\n\n${reply.text.trim()}`
          )
    return [
      `## Discussion, round ${i + 1}`,
      what,
      ...(shortened ? [`(${shortened})`] : []),
      ...body,
      ...(missing.length ? [`(${missing.map((label) => `Panelist ${label}`).join(', ')} gave no reply in this round.)`] : [])
    ].join('\n\n')
  }
  const render = (): string => {
    const parts: string[] = []
    for (let i = 0; i < turns.length; i++) {
      if (depth[i] !== 'out') {
        parts.push(round(turns[i], i))
        continue
      }
      let last = i
      while (last + 1 < turns.length && depth[last + 1] === 'out') last++
      parts.push(last === i ? `## Discussion, round ${i + 1}\n\n(Left out for length.)` : `## Discussion, rounds ${i + 1} to ${last + 1}\n\n(Left out for length.)`)
      i = last
    }
    return parts.join('\n\n')
  }
  for (const next of ['response', 'change', 'out'] as Depth[]) {
    for (let i = 0; i < turns.length - 1 && byteLength(render()) > budget; i++) depth[i] = next
  }
  return render()
}

/** How a debate went and ended, as the administrator is told it. */
function debateEndSentence(debate: DiscussionHeld): string {
  const held = debate.turns.length
  const cut = debate.end === 'summarized' ? 'the user asked for your summary' : debate.end === 'stopped' ? 'the user stopped every panelist' : ''
  const how =
    debate.end === 'settled'
      ? ` It ended after turn ${held} of at most ${debate.rounds}, because no panelist had anything more to add.`
      : debate.end === 'too-few'
        ? ` It stopped after turn ${held}, with fewer than two panelists left in it.`
        : cut && !debate.closing
          ? ` It was cut short in turn ${held}, when ${cut}; a panelist with no message in that turn was stopped before writing one.`
          : ''
  const statements = debate.closing?.length
    ? ` Then each panelist gave its final answer in a closing statement, without seeing the others' closing statements.${cut ? ` The closing statements were cut short when ${cut}; a panelist without one was stopped before giving it.` : ''}`
    : debate.closing
      ? ` The panelists were then asked for their closing statements, but ${cut ? `${cut} before any was given` : 'none gave one'}.`
      : ' No closing statements were given.'
  return how + statements
}

/**
 * A debate as the administrator reads it, within `budget` bytes for its turns: each turn's messages
 * under their letters, then the closing statements, which hold the final answers and are always given
 * in full. Past the budget the oldest turns are left out; the last two are always given.
 */
function debateAtLength(debate: DiscussionHeld, labels: string[], budget: number): string {
  const names = (list: string[]) => list.map((label) => `Panelist ${label}`).join(', ')
  const blocks = debate.turns.map((messages, i) => {
    const quiet = messages.filter((message) => passed(message.text)).map((message) => message.label)
    const missing = labels.filter((label) => !messages.some((message) => message.label === label))
    return [
      `## Debate, turn ${i + 1}`,
      i === 0
        ? 'Each panelist read the opening answers and wrote one short message to the panel: its points against the other answers, each put to one panelist ("@Panelist B:") or to all of them ("@All:"). The number in brackets before a point is the app\'s, after its author\'s letter.'
        : `Each panelist read the debate up to turn ${i} and wrote again: its replies to the points put to it, each under the point's number and with its verdict ("Re A1: Not accepted."), what it made of the replies to its own points, then its new points.`,
      ...messages.filter((message) => !passed(message.text)).map((message) => `### Panelist ${message.label}\n\n${cutToBytes(message.text.trim(), DEBATE_MESSAGE_MAX)}`),
      ...(quiet.length ? [`(${names(quiet)} had nothing to add in this turn.)`] : []),
      ...(missing.length ? [`(${names(missing)} wrote nothing in this turn.)`] : [])
    ].join('\n\n')
  })
  const from = firstTurnKept(blocks.map(byteLength), budget)
  const left = from === 0 ? [] : [`## Debate, ${from === 1 ? 'turn 1' : `turns 1 to ${from}`}\n\n(Left out for length.)`]
  const closing = debate.closing ?? []
  const without = labels.filter((label) => !closing.some((statement) => statement.label === label))
  const statements = closing.length
    ? [
        '## Closing statements',
        "Each panelist gave its final answer, without seeing the others' closing statements: what it changed from its opening answer and why, what it still disputes, then the answer.",
        ...closing.map((statement) => `### Panelist ${statement.label}\n\n${statement.text.trim()}`),
        ...(without.length ? [`(${names(without)} gave no closing statement.)`] : [])
      ]
    : []
  return [...left, ...blocks.slice(from), ...statements].join('\n\n')
}

/**
 * What the administrator is asked to do with a round's answers: the panelists' answers under their
 * anonymous labels and, after a discussion, each round of it; after a debate (#146), its turns and its
 * closing statements. For a follow-up, it chairs the meeting: `meeting` holds the earlier questions and
 * its own summaries of them.
 */
export function adminPrompt(
  question: string,
  answers: { label: string; text: string }[],
  meeting?: MeetingSoFar,
  discussion?: DiscussionHeld
): string {
  const labels = answers.map((a) => a.label)
  const labelList = labels.map((l) => `"${l}"`).join(', ')
  const blocks = answers.map((a) => `### Panelist ${a.label}\n\n${a.text.trim()}`).join('\n\n')
  // A discussion was held when at least one round of it was: the final answers are then its last replies.
  const discussed = !!discussion && discussion.turns.length > 0
  const final = discussed ? ' final' : ''
  // The same scale the window shows (src/shared/consensus.ts).
  const scale = CONSENSUS_LEVELS.map(
    (level) => `    - ${level.min} to ${level.max}, ${level.label.toLowerCase()}: ${level.meaning}.`
  ).join('\n')
  const held = discussion?.turns.length ?? 0
  // A debate: short messages in turns, then closing statements, in place of rounds of new answers.
  const debate = discussed && discussion!.style === 'debate'
  const talked = debate ? 'debate' : 'discussion'
  const talk = !discussed
    ? ''
    : debate
      ? ` Then the panel debated the answers for ${held} turn${held === 1 ? '' : 's'}, as the review of a paper runs: in each turn, every panelist wrote one short message at the same time, replying to the points put to its answer and putting its own to the others, without answering the question again.${debateEndSentence(discussion!)} The panelists were asked to argue plainly and with some life: weigh what an argument shows, never how forcefully it is put.`
      : ` Then the panel discussed the answers for ${held} round${held === 1 ? '' : 's'}: in each round, every panelist read the others' latest answers, replied to them and answered the question again.${discussionEndSentence(discussion!)}`
  const role = meeting
    ? `You are the ADMINISTRATOR of a panel of AI models, and you chair its meeting. The panel has answered the earlier questions below, and you summed up each of those rounds. It has now been asked a follow-up. ${
        meeting.hearing === 'all'
          ? "Before answering it, each panelist read every panelist's earlier answers, so their answers to it are not independent of each other."
          : `Each panelist ${discussed ? 'first answered' : 'answered'} it on its own, having seen only its own earlier answers and none of the others.`
      }${talk} Your job is to collect and organise ${discussed ? `the outcome faithfully: the final answers to the follow-up, and how the ${talked} got there` : 'their answers to the follow-up faithfully'}. You are not a panelist: never put your own ideas into the factors.`
    : discussed
      ? `You are the ADMINISTRATOR of a panel of AI models. Each panelist first answered the same question on its own, without seeing the others.${talk} Your job is to collect and organise the outcome faithfully: each panelist's final answer, and how the ${talked} got there. You are not a panelist: never put your own ideas into the factors.`
      : 'You are the ADMINISTRATOR of a panel of independent AI models. Each panelist answered the same question on its own, without seeing the others. Your job is to collect and organise their feedback faithfully. You are not a panelist: never put your own ideas into the factors.'
  const history = meeting
    ? `## The meeting so far

${meeting.earlier
  .map(
    (round, i) =>
      `### Question ${i + 1}\n\n${round.question.trim()}\n\n### Your summary of the answers to question ${i + 1}\n\n${round.summary?.trim() || '(None: that round was not summed up.)'}`
  )
  .join('\n\n')}

`
    : ''
  // A long discussion is shortened to fit, around the opening answers, which are always given in full.
  const closingBytes = (discussion?.closing ?? []).reduce((sum, statement) => sum + byteLength(statement.text), 0)
  const talks = !discussed
    ? ''
    : debate
      ? debateAtLength(discussion!, labels, Math.max(MIN_TALK_BUDGET, ADMIN_ANSWERS_BUDGET - byteLength(blocks) - closingBytes))
      : talkAtLength(discussion!.turns, labels, Math.max(MIN_TALK_BUDGET, ADMIN_ANSWERS_BUDGET - byteLength(blocks)))
  // Where each panelist's final answer is to be read from.
  const finalIs = !debate
    ? "Each panelist's final answer is the revised answer in its last reply, or its opening answer if it gave no reply."
    : discussion!.closing?.length
      ? 'Each panelist\'s final answer is under "Final answer" in its closing statement. A panelist that gave no closing statement keeps its opening answer, without what it plainly accepted or withdrew in the debate.'
      : "No panelist gave a closing statement, so each panelist's final answer is its opening answer, without what it plainly accepted or withdrew in the debate."
  const answersSection = discussed
    ? `## Opening answers${meeting ? ' to the follow-up' : ''} (identities hidden)

Each panelist answered on its own, without seeing the others' answers.

${blocks}

${talks}

${finalIs}`
    : `## Panelist answers${meeting ? ' to the follow-up' : ''} (identities hidden)

${blocks}`
  const pointFields = discussed ? '{"point", "weight", "raised_by", "round", "held_by"}' : '{"point", "weight", "raised_by"}'
  return `${role}

${history}## ${meeting ? 'Follow-up question (this round)' : 'Question'}

${question.trim()}

${answersSection}

## What to produce

Return one JSON object with these fields:

- "factors": the distinct factors, considerations, options or recommendations ${discussed ? "in the panelists' final answers" : 'the panelists raised'}, at the level of detail the panelists themselves ranked them.
  - Make one row per item a panelist listed or clearly emphasised. Fold sub-points, examples and "how to check it" advice into that item's description and notes; do not turn them into rows of their own.
  - Merge items from different panelists that mean the same thing even when worded differently (for example "advisor fit" and "relationship with your PI"). Keep items that differ in substance separate.
  - Within one panelist, ranks should normally be distinct. Give two factors the same rank from the same panelist only when that panelist explicitly combined them into one item that other panelists treat separately.
  - Distinct points made outside a panelist's numbered list (caveats, side remarks) also count; rank them after that panelist's list, in the order they appear.
  - This usually gives between 5 and 20 factors.
  - "name": a short label of 2 to 6 words. "description": one sentence.
  - "positions": exactly one entry for each panelist (${labelList}), each with:
    - "panelist": the label.
    - "rank": where that panelist placed this factor${discussed ? ' in its final answer' : ''}, 1 = most important. Use the panelist's own numbering if it gave one; otherwise infer it from order and emphasis. Use null if the panelist did not mention the factor at all. Ranks follow each panelist's own list, so two panelists can both rank different factors 1.
    - "note": at most 25 words paraphrasing what that panelist said about it${discussed ? ` in its final answer, saying so if the ${talked} changed its view of it` : ''}, or "" when rank is null.
  - Order factors by how many panelists mention them (most first), then by average rank.
- "estimates": the numbers the question asks for, if it asks for any (speeds, times, costs, sizes, probabilities). Use [] if it asks for none or no panelist gave a number.
  - Make one entry per quantity that at least one panelist estimated, for example "Training speed on a V100S". Merge the same quantity across panelists; keep different quantities separate (for example two software backends on the same machine). Skip quantities fixed by definition, such as a baseline every panelist set to 1.
  - "name": 2 to 8 words. "unit": the unit every value of this quantity is in, such as "× RTX 3090 speed", "hours" or "USD". Give quantities that should be compared on one axis the same unit text.
  - "positions": exactly one entry for each panelist (${labelList}), each with:
    - "panelist": the label.
    - "low", "likely", "high": that panelist's lowest plausible, most likely and highest plausible value${discussed ? ' in its final answer' : ''}, as plain numbers in the unit above.
      - Copy the panelist's own numbers. Convert them only between units (minutes to hours) or with arithmetic on numbers that panelist gave (its two speeds into a ratio). Never bring in figures of your own.
      - A single number goes in "likely", with "low" and "high" null. A range without a most likely value leaves "likely" null. Use null for all three when the panelist gave no number for this quantity.
      - If a panelist gave one estimate for something other panelists split into several quantities, use it for each of them and say so in the note.
    - "note": at most 25 words: the assumptions the number rests on (batch size, sequence length, precision and so on), or why the panelist gave no number, if it said why. Use "" when the panelist did not address this quantity.
- "summary_markdown": a 150 to 400 word synthesis in Markdown that answers the ${meeting ? 'follow-up ' : ''}question from the panel's combined view${discussed ? ` at the end of the ${talked}` : ''}. Lead with the points of consensus, then points only some panelists raised, then where they ${discussed ? 'still ' : ''}disagree. For numbers, give the spread of the panelists' estimates rather than a single value.${meeting ? " Where a panelist's view has moved since the earlier rounds, say how." : ''}${
    !discussed
      ? ''
      : debate
        ? ' Say how the debate moved the panel: which points were accepted and on whose argument, which were withdrawn, which panelists changed their answer, and which disagreements still stand after it. Describe a point in words and do not cite its number ("A1"): your reader may not have the numbers at hand.'
        : ' Say how the discussion moved the panel: which panelists changed their view, on what, and whose arguments moved them.'
  } Refer to panelists as "Panelist A" and so on.
- "disagreements": places where panelists${discussed ? "' final answers" : ''} contradict each other, rank the same factor very differently, or give numbers that differ because they assumed different setups, as {"topic", "detail"}. Use [] if none.
- "unique_insights": notable points only one panelist raised, as {"panelist", "point"}. Use [] if none.
- "admin_additions": important points that NO panelist raised, from your own knowledge, kept separate so the matrix stays faithful to the panel. Use [] if none.
- "points": the points your summary's answer rests on, as ${pointFields}: its bottom line first, then the main reasons, recommendations, numbers and caveats behind it. The app works out from these how much of the consensus comes from each panelist, so be exact about who raised what.
  - Make one entry per distinct point your summary uses, usually between 3 and 12: points only one or some panelists made as well as those every panelist made, since who raised which is what tells the panelists apart. Leave out points the panel rejected, points still in dispute, and your own additions.
  - "point": the point in one sentence.
  - "weight": how much the answer rests on it: 3 for the bottom line and the main reasons for it, 2 for a supporting point, 1 for a minor point or caveat.
  - "raised_by": the labels of the panelists ${
    discussed
      ? `who brought the point to the panel: those whose opening answers made it, or, for a point that no opening answer made, those who made it in the ${debate ? 'turn of the debate' : 'round of discussion'} where it first came up. A panelist that made the point only after reading it from another did not raise it`
      : 'whose answers make the point, in substance even if worded differently'
  }.${
    discussed
      ? `
  - "round": where the point first came up: 0 for the opening answers, ${debate ? '1 for the first turn of the debate, and so on, the closing statements counting as one more turn' : '1 for the first round of discussion, and so on'}.
  - "held_by": the labels of the panelists whose final answers make the point, whoever raised it.`
      : ''
  }
- "consensus": how far the panelists agree on the answer to the question${discussed ? ' in their final answers' : ''}, as {"reason", "score"}. Write this field last, once the rest is settled.
  - "reason": one sentence of at most 30 words on what the score rests on: the main thing the panelists agree on and the main thing they differ on, the weightier of the two first. Refer to panelists as "Panelist A" and so on.
  - "score": a whole number from 0 to 100 on this scale, where "they" are the panelists:
${scale}
  - Weigh the bottom line most: the answer a reader would take away from each panelist. When no answer has a majority behind it (an even split, or every panelist with a different answer), the score is below 20, whatever side points they share. One panelist who departs from the rest does not make a split. Then weigh the main points and their order, then any numbers. Ranges that overlap agree; numbers far apart do not.
  - Find the band whose description fits the answers before you choose the number. When two bands each fit in part, take the lower one.
  - Differences in wording, length and format do not count. A point only one panelist raised counts only as far as it changes the answer.
  - Rate the panelists'${final} answers as they stand: not your own view of the question, and not whether the answers are right.
  - Use null for "score" when only one panelist answered, and say so in "reason".

Do not use any tools. Output only the JSON object.`
}

const str = { type: 'string' } as const
const numberOrNull = { type: ['number', 'null'] } as const

/**
 * The JSON the administrator returns, for the CLIs that can hold it to a schema. After a discussion,
 * each point also says where it first came up and who holds it in the end.
 */
export function adminSchema(discussed = false) {
  return {
  type: 'object',
  additionalProperties: false,
  required: ['summary_markdown', 'factors', 'estimates', 'disagreements', 'unique_insights', 'admin_additions', 'points', 'consensus'],
  properties: {
    summary_markdown: str,
    factors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'description', 'positions'],
        properties: {
          name: str,
          description: str,
          positions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['panelist', 'rank', 'note'],
              properties: {
                panelist: str,
                rank: { type: ['integer', 'null'] },
                note: str
              }
            }
          }
        }
      }
    },
    estimates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'unit', 'positions'],
        properties: {
          name: str,
          unit: str,
          positions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['panelist', 'low', 'likely', 'high', 'note'],
              properties: {
                panelist: str,
                low: numberOrNull,
                likely: numberOrNull,
                high: numberOrNull,
                note: str
              }
            }
          }
        }
      }
    },
    disagreements: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'detail'],
        properties: { topic: str, detail: str }
      }
    },
    unique_insights: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['panelist', 'point'],
        properties: { panelist: str, point: str }
      }
    },
    admin_additions: { type: 'array', items: str },
    points: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: discussed ? ['point', 'weight', 'raised_by', 'round', 'held_by'] : ['point', 'weight', 'raised_by'],
        properties: {
          point: str,
          weight: { type: 'integer' },
          raised_by: { type: 'array', items: str },
          ...(discussed ? { round: { type: 'integer' }, held_by: { type: 'array', items: str } } : {})
        }
      }
    },
    // Last, and the reason before the score: the rating follows from what was just written.
    consensus: {
      type: 'object',
      additionalProperties: false,
      required: ['reason', 'score'],
      properties: {
        reason: str,
        score: { type: ['integer', 'null'] }
      }
    }
  }
  }
}

/** The schema for a round without a discussion. */
export const ADMIN_SCHEMA = adminSchema(false)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value)
}

function rankOf(value: unknown): number | null {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : value
  return typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.round(n) : null
}

function cleanLabel(value: unknown): string {
  return text(value).replace(/^panelist\s+/i, '').toUpperCase()
}

/** A number, or the first number in a string ("~1,200", "0.75×"); null otherwise. */
function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match = value
    .replace(/\u2212/g, '-') // the minus sign
    .replace(/[,\s_]/g, '')
    .match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i)
  const n = match ? Number(match[0]) : NaN
  return Number.isFinite(n) ? n : null
}

/** One position per panelist for each quantity; quantities nobody gave a number for are dropped. */
function normalizeEstimates(raw: unknown, panelists: string[]): EstimateQuantity[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((e: Loose) => e && text(e.name))
    .map((e: Loose) => {
      const given = new Map<string, Loose>()
      for (const p of Array.isArray(e.positions) ? e.positions : []) given.set(cleanLabel(p?.panelist), p)
      return {
        name: text(e.name),
        unit: text(e.unit),
        positions: panelists.map((label) => {
          const p = given.get(label)
          return { panelist: label, low: numberOf(p?.low), likely: numberOf(p?.likely), high: numberOf(p?.high), note: text(p?.note) }
        })
      }
    })
    .filter((e: EstimateQuantity) => e.positions.some((p) => p.low !== null || p.likely !== null || p.high !== null))
}

/** Panelist labels, each once and only those on the panel: from a list, or from text such as "A, B and C". */
function labelsOf(value: unknown, panelists: string[]): string[] {
  const given = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/,|;|&|\band\b/i) : []
  const labels: string[] = []
  for (const item of given) {
    const label = cleanLabel(item)
    if (panelists.includes(label) && !labels.includes(label)) labels.push(label)
  }
  return labels
}

/**
 * The points the consensus rests on, each with a weight from 1 to 3 (2 when none is given) and the
 * panelists who raised it, by the labels on the panel. After a discussion, where each first came up
 * and who holds it in the end.
 */
function normalizePoints(raw: unknown, panelists: string[]): ConsensusPoint[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((p: Loose) => p && text(p.point))
    .map((p: Loose) => {
      const weight = numberOf(p.weight)
      const point: ConsensusPoint = {
        point: text(p.point),
        weight: weight === null ? 2 : Math.min(3, Math.max(1, Math.round(weight))),
        raised_by: labelsOf(p.raised_by, panelists)
      }
      if (p.round !== undefined || p.held_by !== undefined) {
        point.round = Math.max(0, Math.round(numberOf(p.round) ?? 0))
        point.held_by = labelsOf(p.held_by, panelists)
      }
      return point
    })
}

/**
 * The administrator's rating of how far the panelists agree: a whole number from
 * 0 to 100. No score when it gave none, or when it had a single answer to rate.
 */
function normalizeConsensus(raw: unknown, panelists: string[]): ConsensusRating {
  const fields = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Loose) : null
  // A bare number ("72", "72/100") is taken as the score.
  let score = panelists.length < 2 ? null : numberOf(fields ? fields.score : raw)
  // "0.72": rated from 0 to 1 instead.
  if (score !== null && score > 0 && score < 1) score *= 100
  return {
    score: score === null ? null : Math.round(Math.min(100, Math.max(0, score))),
    reason: fields ? text(fields.reason ?? fields.rationale) : ''
  }
}

/**
 * Validate and repair the administrator's JSON: every factor gets exactly one
 * position per panelist (missing ones become "not mentioned"), and factors are
 * sorted by coverage, then by average rank. Estimates get one position per
 * panelist as well, and the consensus score is brought within 0 to 100.
 */
export function normalizeReport(raw: unknown, panelists: string[]): AdminReport | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Loose
  if (!Array.isArray(data.factors) && typeof data.summary_markdown !== 'string' && !Array.isArray(data.estimates)) return null

  const factors: MatrixFactor[] = (Array.isArray(data.factors) ? data.factors : [])
    .filter((f: Loose) => f && text(f.name))
    .map((f: Loose) => {
      const given = new Map<string, Loose>()
      for (const p of Array.isArray(f.positions) ? f.positions : []) given.set(cleanLabel(p?.panelist), p)
      return {
        name: text(f.name),
        description: text(f.description),
        positions: panelists.map((label) => {
          const p = given.get(label)
          const rank = rankOf(p?.rank)
          return { panelist: label, rank, note: rank === null ? '' : text(p?.note) }
        })
      }
    })

  const coverage = (f: MatrixFactor) => f.positions.filter((p) => p.rank !== null).length
  const avgRank = (f: MatrixFactor) => {
    const ranks = f.positions.map((p) => p.rank).filter((r): r is number => r !== null)
    return ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : Infinity
  }
  factors.sort((a, b) => coverage(b) - coverage(a) || avgRank(a) - avgRank(b))

  return {
    summary_markdown: text(data.summary_markdown),
    factors,
    estimates: normalizeEstimates(data.estimates, panelists),
    consensus: normalizeConsensus(data.consensus, panelists),
    disagreements: (Array.isArray(data.disagreements) ? data.disagreements : [])
      .map((d: Loose) => ({ topic: text(d?.topic), detail: text(d?.detail) }))
      .filter((d: { topic: string; detail: string }) => d.topic || d.detail),
    unique_insights: (Array.isArray(data.unique_insights) ? data.unique_insights : [])
      .map((u: Loose) => ({ panelist: cleanLabel(u?.panelist), point: text(u?.point) }))
      .filter((u: { point: string }) => u.point),
    admin_additions: (Array.isArray(data.admin_additions) ? data.admin_additions : [])
      .map((a: unknown) => text(a))
      .filter(Boolean),
    points: normalizePoints(data.points, panelists)
  }
}
