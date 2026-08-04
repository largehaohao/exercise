import type {
  Category,
  Exercise,
  Session,
  SessionItem,
  Template,
} from '../db/types'

export type TrainingSnapshotData = {
  categories: Category[]
  exercises: Exercise[]
  sessions: Session[]
  sessionItems: SessionItem[]
  templates: Template[]
}
