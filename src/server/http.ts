import type { Profile } from '../domain/types'
export type StudyOptions = {
  catalogue?: boolean
  adaptive?: boolean
  decisions?: boolean
  placement?: boolean
  academic?: boolean
  classroom?: boolean
}
export type Context = { options?: StudyOptions; db: D1Database; user: Profile; now: number; origin: string }
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export function ensure(test: unknown, status: number, message: string): asserts test {
  if (!test) throw new ApiError(status, message)
}
export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export const id = () => crypto.randomUUID()
