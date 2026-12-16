import { seatAsRan, type Run } from './types'

/**
 * The panel's answers as one text to copy and paste elsewhere: each answer under
 * the name of the model that wrote it, word for word.
 *
 *   claude-fable-5-2-max says:
 *
 *   <the answer, as the model wrote it>
 *
 *   gemini-4-carbon says:
 *
 *   <the answer, as the model wrote it>
 *
 * Pure functions, so offline scripts can check them.
 */

/**
 * The model a seat ran, then its effort: "claude-opus-5-5-high", "gemini-4-carbon".
 * The model is the one the CLI itself named, where it named one; otherwise the one
 * chosen for the seat; otherwise the agent ("codex").
 */
export function modelName(run: Run, seatId: string): string {
  // The effort it ran with: developer mode can lower the seat's.
  const seat = seatAsRan(run, seatId)
  const agent = run.agents[seatId]
  // A conversation can use a second, smaller model on the side: the one that wrote the most is the seat's.
  const used = [...(agent?.usage ?? [])].filter((u) => u.model).sort((a, b) => b.output - a.output)[0]?.model
  let model = (agent?.model || used || seat.model || '').trim()
  // Claude Code takes short names ("opus"): say whose model it is.
  if (model && seat.agent === 'claude' && !/claude/i.test(model)) model = `claude-${model}`
  return [model || seat.agent, seat.effort].filter(Boolean).join('-')
}

/** The seats whose answer the administrator receives, in the panel's order, each with its model's name. */
export function namedAnswers(run: Run): { seatId: string; name: string; text: string }[] {
  const answers = run.panel
    .filter((id) => run.agents[id]?.status === 'done' && run.agents[id]!.text.trim())
    .map((id) => ({ seatId: id, name: modelName(run, id), text: run.agents[id]!.text.trim() }))
  // Two seats of one model at one effort: the second is "… (2)".
  const seen = new Map<string, number>()
  for (const answer of answers) {
    const n = (seen.get(answer.name) ?? 0) + 1
    seen.set(answer.name, n)
    if (n > 1) answer.name = `${answer.name} (${n})`
  }
  return answers
}

/** Every answer under its model's name, a blank line apart. '' when nobody has answered. */
export function answersText(run: Run): string {
  return namedAnswers(run)
    .map((a) => `${a.name} says:\n\n${a.text}`)
    .join('\n\n')
}
