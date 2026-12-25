import type { z } from 'zod'

// All feature tools go through the same authentication, scopes and save controls.
export type RegisterTool = <S extends z.ZodObject>(
  name: string,
  description: string,
  schema: S,
  readOnly: boolean,
  run: (v: z.infer<S>) => Promise<Record<string, unknown>>,
  show?: boolean,
) => void
