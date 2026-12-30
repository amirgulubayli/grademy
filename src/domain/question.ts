import { z } from 'zod'
const label = z.string().trim().min(1).max(140)
export const questionSchema = z.strictObject({
  topic: label.describe('Short course or concept name.'),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(650)
    .describe('One original question, with all necessary givens. Keep the answer hidden.'),
  choices: z.array(label).min(2).max(6).optional().describe('Answer buttons. Omit for a written response.'),
  items: z
    .array(label)
    .min(2)
    .max(6)
    .optional()
    .describe('For classification only. Each item gets the same set of choices.'),
  reasoning: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .optional()
    .describe('Optional prompt for the deciding step, alongside answer buttons.'),
  hint: z.string().trim().min(1).max(320).optional().describe('One small cue without the solution.'),
})
export type Question = z.infer<typeof questionSchema>
export function validQuestion(q: Question) {
  const unique = (a?: string[]) =>
    !a || new Set(a.map((x) => x.normalize('NFKC').toLowerCase())).size === a.length
  return !((q.items || q.reasoning) && !q.choices) && unique(q.choices) && unique(q.items)
}
export const interactiveLesson =
  'Keep Grademy active for this study thread after the first invocation, including short replies like “why?”, a bare answer or “next”. Never require another mention when tools remain accessible. Honour a request to stop or switch topics. On a new topic or after setup use get_lesson_plan for the requested objective. Before a practice turn, call present_question for one interactive check without saving. Use items and choices for classification, choices for a decision, or a written response for reasoning. Use issue_activity instead for an approved saved attempt. Do not issue both. If present_question is unavailable, use issue_activity with permission or ask one concise question in chat. Never claim buttons were rendered. For voice, explanations or a request for plain chat, teach directly. After an answer, address the reasoning, use the saved receipt or get_work for a tracked attempt, then give the next Grademy check when appropriate. Do not save private answers or treat setup approval as permission to log practice.'
