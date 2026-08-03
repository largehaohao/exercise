export type User = {
  id?: number
  name: string
  createdAt: number
}

export type Category = {
  id?: number
  userId: number
  name: string
  emoji?: string
  sortOrder: number
}

export type Exercise = {
  id?: number
  userId: number
  categoryId: number
  name: string
  groupLabel: string
  note?: string
  sortOrder: number
}

export type Session = {
  id?: number
  userId: number
  date: string // YYYY-MM-DD, unique per user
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
  userId: number
  name: string
  createdAt: number
  items: TemplateItem[]
}
