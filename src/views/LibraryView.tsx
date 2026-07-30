import { useCallback, useEffect, useState } from 'react'
import { CategoryPanel } from '../components/library/CategoryPanel'
import { ExercisePanel } from '../components/library/ExercisePanel'
import { getDb, type TrainingDB } from '../db/database'
import type { Category, Exercise } from '../db/types'
import * as categoriesRepo from '../db/categoriesRepo'
import * as exercisesRepo from '../db/exercisesRepo'

export function LibraryView(props: {
  db?: TrainingDB
  mutatingDisabled: boolean
}) {
  const db = props.db ?? getDb()
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const cats = await categoriesRepo.listCategories(db)
        if (cancelled) return
        setCategories(cats)
        setSelectedId((prev) => {
          if (prev != null && cats.some((c) => c.id === prev)) return prev
          return cats[0]?.id ?? null
        })
      } catch {
        if (!cancelled) {
          setCategories([])
          setSelectedId(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, tick])

  useEffect(() => {
    if (selectedId == null) {
      setExercises([])
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const list = await exercisesRepo.listExercisesByCategory(db, selectedId)
        if (!cancelled) setExercises(list)
      } catch {
        if (!cancelled) setExercises([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, selectedId, tick])

  const selected = categories.find((c) => c.id === selectedId) ?? null

  return (
    <div className="library-view">
      <header className="page-header">
        <div>
          <p className="eyebrow">EXERCISE LIBRARY</p>
          <h1>动作库</h1>
          <p className="page-description">
            按分类沉淀动作，让每日训练的安排更快、更一致。
          </p>
        </div>
        <div className="page-summary">
          <strong>{categories.length}</strong>
          <span>个动作分类</span>
        </div>
      </header>
      <div className="library-layout">
        <CategoryPanel
          db={db}
          categories={categories}
          selectedId={selectedId}
          mutatingDisabled={props.mutatingDisabled}
          onSelect={setSelectedId}
          onChanged={refresh}
        />
        <ExercisePanel
          db={db}
          categoryId={selectedId}
          categoryName={selected?.name ?? null}
          exercises={exercises}
          mutatingDisabled={props.mutatingDisabled}
          onChanged={refresh}
        />
      </div>
    </div>
  )
}
