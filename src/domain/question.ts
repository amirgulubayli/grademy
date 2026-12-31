import { z } from 'zod'
const cue = z.string().trim().min(1).max(320)
const label = z.string().trim().min(1).max(140)
export const questionSchema = z.strictObject({
  subjectId: z.uuid().optional().describe('The saved course if known. Omit for a new topic.'),
  skill: label.optional().describe('One precise subskill from the learner’s current map, if available.'),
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
  order: z
    .array(label)
    .min(2)
    .max(8)
    .optional()
    .describe('Steps to arrange. Supply shuffled steps without choices, items or a solution.'),
  reasoning: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .optional()
    .describe('Optional prompt for the deciding step, alongside answer buttons.'),
  hint: cue.optional().describe('One small cue without the solution. Omit if using hints.'),
  hints: z
    .array(cue)
    .min(1)
    .max(3)
    .optional()
    .describe('Progressive cues, from a small nudge to a worked first step. Never give the final answer.'),
})
export type Question = z.infer<typeof questionSchema>
export function validQuestion(q: Question) {
  const unique = (a?: string[]) =>
    !a || new Set(a.map((x) => x.normalize('NFKC').toLowerCase())).size === a.length
  return (
    !(q.order && (q.items || q.choices)) &&
    !(q.items && !q.choices) &&
    !(q.reasoning && !q.choices && !q.order) &&
    !(q.hint && q.hints) &&
    [q.choices, q.items, q.order, q.hints].every(unique)
  )
}
export const interactiveLesson =
  'Keep Grademy active for this study thread after the first invocation, including short replies like “why?”, a bare answer or “next”. Never require another mention when tools remain accessible. Honour a request to stop or switch topics. On a new topic or after setup use get_lesson_plan with the requested objective broken into short, observable skills in prerequisite order. Follow skillPlan.next and adapt after each answer. If no map exists, infer the skills from the material and use get_skill_map before the first check. Before a practice turn, call present_question for one interactive check without saving. If available, use get_skill_map for saved skills and follow the recommended teaching move. Use items and choices for classification, order for shuffled steps, choices for a decision, or a written response for reasoning. Offer progressive hints only on request. Honour difficulty changes without counting them as failures. Use issue_activity instead for an approved saved attempt. Do not issue both. If present_question is unavailable, use issue_activity with permission or ask one concise question in chat. Never claim buttons were rendered. For voice, explanations or a request for plain chat, teach directly. After an answer, address the reasoning, use the saved receipt or get_work for a tracked attempt, then give the next Grademy check when appropriate. Only with explicit approval for the check, use record_skill_check for tutor-judged evidence of the actual reasoning and assistance, then refresh get_skill_map. An unsaved card stays private unless the learner explicitly changes that choice. Never infer competence from button clicks alone. Setup approval does not permit practice logging.'
