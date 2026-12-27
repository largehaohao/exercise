import { useCallback, useEffect, useState } from 'react'
import { CategoryPanel } from '../components/library/CategoryPanel'
import { ExercisePanel } from '../components/library/ExercisePanel'
import { TemplatePanel } from '../components/library/TemplatePanel'
import { getDb, type TrainingDB } from '../db/database'
import type { Category, Exercise } from '../db/types'
import * as categoriesRepo from '../db/categoriesRepo'
import * as exercisesRepo from '../db/exercisesRepo'

type SectionId = 'exercises' | 'templates'

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'exercises', label: '动作管理' },
  { id: 'templates', label: '模板管理' },
]

export function LibraryView(props: {
  db?: TrainingDB
  dataEpoch?: number
  mutatingDisabled: boolean
  onOpenToday?: () => void
}) {
  const db = props.db ?? getDb()
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [totals, setTotals] = useState({ exercises: 0, templates: 0 })
  const [tick, setTick] = useState(0)
  const [section, setSection] = useState<SectionId>('exercises')
  const [mobileCategoryManagerOpen, setMobileCategoryManagerOpen] = useState(false)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [cats, exCount, tplCount] = await Promise.all([
          categoriesRepo.listCategories(db),
          db.exercises.count(),
          db.templates.count(),
        ])
        if (cancelled) return
        setCategories(cats)
        setTotals({ exercises: exCount, templates: tplCount })
        setSelectedId((prev) => {
          if (prev != null && cats.some((c) => c.id === prev)) return prev
          return cats[0]?.id ?? null
        })
      } catch {
        if (!cancelled) {
          setCategories([])
          setTotals({ exercises: 0, templates: 0 })
          setSelectedId(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, tick, props.dataEpoch])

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
  }, [db, selectedId, tick, props.dataEpoch])

  const selected = categories.find((c) => c.id === selectedId) ?? null

  return (
    <div className="library-view">
      <header className="page-header">
        <div>
          <h1>动作库</h1>
          <p className="page-description page-meta-line">
            <span>{categories.length} 个分类</span>
            <span aria-hidden="true">·</span>
            <span>{totals.exercises} 个动作</span>
            <span aria-hidden="true">·</span>
            <span>{totals.templates} 份模板</span>
          </p>
        </div>
      </header>
      <div
        className="library-sections"
        role="tablist"
        aria-label="动作库内容"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          const next: SectionId =
            section === 'exercises' ? 'templates' : 'exercises'
          setSection(next)
          e.currentTarget
            .querySelector<HTMLButtonElement>(`#library-tab-${next}`)
            ?.focus()
        }}
      >
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`library-tab-${item.id}`}
            aria-controls={
              section === item.id ? `library-panel-${item.id}` : undefined
            }
            aria-selected={section === item.id}
            tabIndex={section === item.id ? 0 : -1}
            onClick={() => setSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {section === 'exercises' ? (
        <>
          <div className="mobile-category-picker">
            <div
              className="mobile-category-pills"
              role="group"
              aria-label="动作分类切换"
            >
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={
                    selectedId === category.id
                      ? 'mobile-category-pill is-active'
                      : 'mobile-category-pill'
                  }
                  aria-label={`切换至 ${category.name}`}
                  aria-pressed={selectedId === category.id}
                  onClick={() => setSelectedId(category.id!)}
                >
                  {[category.emoji, category.name].filter(Boolean).join(' ')}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mobile-category-manager-toggle"
              aria-expanded={mobileCategoryManagerOpen}
              onClick={() => setMobileCategoryManagerOpen((open) => !open)}
            >
              {mobileCategoryManagerOpen ? '收起分类' : '管理分类'}
            </button>
          </div>
          <div
            className="library-layout"
            role="tabpanel"
            id="library-panel-exercises"
            aria-labelledby="library-tab-exercises"
          >
            <div
              className={
                mobileCategoryManagerOpen
                  ? 'mobile-category-manager open'
                  : 'mobile-category-manager'
              }
            >
              <CategoryPanel
                db={db}
                categories={categories}
                selectedId={selectedId}
                mutatingDisabled={props.mutatingDisabled}
                onSelect={setSelectedId}
                onChanged={refresh}
              />
            </div>
            <ExercisePanel
              db={db}
              categoryId={selectedId}
              categoryName={selected?.name ?? null}
              exercises={exercises}
              mutatingDisabled={props.mutatingDisabled}
              dataEpoch={props.dataEpoch}
              onChanged={refresh}
            />
          </div>
        </>
      ) : (
        <div
          role="tabpanel"
          id="library-panel-templates"
          aria-labelledby="library-tab-templates"
        >
          <TemplatePanel
            db={db}
            dataEpoch={props.dataEpoch}
            mutatingDisabled={props.mutatingDisabled}
            onChanged={refresh}
            onOpenToday={props.onOpenToday}
          />
        </div>
      )}
    </div>
  )
}
