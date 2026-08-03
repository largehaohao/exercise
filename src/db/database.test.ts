// src/db/database.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb } from './database'

describe('TrainingDB', () => {
  beforeEach(async () => {
    const db = createDb('test-training-db')
    await db.delete()
    await db.open()
    db.close()
  })

  it('opens with expected tables', async () => {
    const db = createDb('test-training-db')
    await db.open()
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ['categories', 'exercises', 'meta', 'sessionItems', 'sessions', 'templates', 'users'].sort(),
    )
    db.close()
  })
})
