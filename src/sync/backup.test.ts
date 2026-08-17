import { describe, it, expect } from 'vitest'
import { SEED_CATALOG } from '../db/seed-catalog'
import { hasMeaningfulData } from './backup'
import type { TrainingSnapshotData } from './types'

function seedSnapshot(): TrainingSnapshotData {
  const categories = SEED_CATALOG.map((cat, i) => ({
    id: i + 1,
    name: cat.name,
    emoji: cat.emoji,
    sortOrder: i,
  }))
  const exercises = SEED_CATALOG.flatMap((cat, ci) => {
    const categoryId = ci + 1
    return Object.entries(cat.groups).flatMap(([groupLabel, names]) =>
      names.map((name, ni) => ({
        id: categoryId * 1000 + ni,
        categoryId,
        name,
        groupLabel,
        sortOrder: ni,
      })),
    )
  })
  return {
    categories,
    exercises,
    sessions: [],
    sessionItems: [],
    templates: [],
  }
}

describe('hasMeaningfulData', () => {
  it('treats a untouched seed catalog as empty of user work', () => {
    expect(hasMeaningfulData(seedSnapshot())).toBe(false)
  })

  it('treats an empty database as empty of user work', () => {
    expect(
      hasMeaningfulData({
        categories: [],
        exercises: [],
        sessions: [],
        sessionItems: [],
        templates: [],
      }),
    ).toBe(false)
  })

  it('treats a customized library as meaningful even without sessions', () => {
    const data = seedSnapshot()
    data.exercises.push({
      id: 99_999,
      categoryId: 1,
      name: '自编动作',
      groupLabel: '自定义',
      sortOrder: 99,
    })
    expect(hasMeaningfulData(data)).toBe(true)
  })

  it('treats sessions and templates as meaningful', () => {
    const withSession = seedSnapshot()
    withSession.sessionItems.push({
      id: 1,
      sessionId: 1,
      exerciseId: 1,
      name: '提踵',
      categoryName: '脚踝',
      groupLabel: '肌力训练',
      completed: false,
      sortOrder: 0,
    })
    expect(hasMeaningfulData(withSession)).toBe(true)

    const withTemplate = seedSnapshot()
    withTemplate.templates.push({
      id: 1,
      name: '晨练',
      createdAt: 1,
      items: [{ exerciseId: 1, nameSnapshot: '提踵' }],
    })
    expect(hasMeaningfulData(withTemplate)).toBe(true)
  })
})
