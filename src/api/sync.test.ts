import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { putSync } from './sync'

describe('putSync', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns conflict payload on 409', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        text: async () =>
          JSON.stringify({
            error: 'server snapshot is newer',
            snapshot: { updatedAt: 200, data: null },
          }),
      })),
    )

    const result = await putSync(
      100,
      {
        categories: [],
        exercises: [],
        sessions: [],
        sessionItems: [],
        templates: [],
      },
      false,
    )
    expect(result).toEqual({
      ok: false,
      conflict: true,
      snapshot: { updatedAt: 200, data: null },
    })
  })

  it('rethrows non-conflict errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 500,
        text: async () => JSON.stringify({ error: 'boom' }),
      })),
    )
    await expect(
      putSync(
        100,
        {
          categories: [],
          exercises: [],
          sessions: [],
          sessionItems: [],
          templates: [],
        },
        false,
      ),
    ).rejects.toBeInstanceOf(ApiError)
  })
})
