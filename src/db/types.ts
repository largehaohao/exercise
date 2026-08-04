export type Category = {
  id?: number
  name: string
  emoji?: string
  sortOrder: number
}

export type Exercise = {
  id?: number
  categoryId: number
  name: string
  groupLabel: string
  note?: string
  sortOrder: number
}

export type Session = {
  id?: number
  date: string // YYYY-MM-DD, unique
  createdAt: number
  updatedAt: number
}

export type SessionItem = {
  id?: number
  sessionId: number
  exerciseId: number | null
  name: string
  categoryName: string
  groupLabel: string
  completed: boolean
  note?: string
  sortOrder: number
}

export type TemplateItem = {
  exerciseId: number
  nameSnapshot: string
}

export type Template = {
  id?: number
  name: string
  createdAt: number
  items: TemplateItem[]
}

/** Local multi-profile store (legacy); cloud auth uses api/auth instead. */
export type UserProfile = {
  id: string
  name: string
  createdAt: number
  passwordHash?: string
  passwordSalt?: string
}
