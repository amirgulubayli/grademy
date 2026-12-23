import type { Mode, Visual } from '../domain/types'

export type Practice = {
  title: string
  topic: string
  prompt: string
  choices?: string[]
  solution: string
  explanation: string
  hint: string
  visual?: Visual
  mode: Mode
}

export type Item = Omit<Practice, 'mode' | 'topic'>

export function calculation(
  title: string,
  prompt: string,
  value: number,
  hint: string,
  explanation: string,
  visual?: Visual,
): Item {
  return { title, prompt, solution: String(value), hint, explanation, ...(visual && { visual }) }
}

export function choice(
  title: string,
  prompt: string,
  solution: string,
  wrong: string[],
  hint: string,
  explanation: string,
): Item {
  return { title, prompt, solution, choices: [solution, ...wrong], hint, explanation }
}
