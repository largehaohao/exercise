import { useState } from 'react'
import type { TrainingDB } from '../../db/database'
import type { Category } from '../../db/types'
import * as categoriesRepo from '../../db/categoriesRepo'
import { ConfirmDialog } from '../ConfirmDialog'

export function CategoryPanel(props: {
  db: TrainingDB
  categories: Category[]
  selectedId: number | null
  mutatingDisabled: boolean
  onSelect: (id: number) => void
  onChanged: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null)
  const [deleteHasChildren, setDeleteHasChildren] = useState(false)

  async function handleAdd() {
    const name = newName.trim()
    if (!name || props.mutatingDisabled) return
    await categoriesRepo.createCategory(props.db, { name })
    setNewName('')
    setAdding(false)
    props.onChanged()
  }

  async function handleRename(id: number) {
    const name = renameValue.trim()
    if (!name || props.mutatingDisabled) return
    await categoriesRepo.renameCategory(props.db, id, name)
    setRenamingId(null)
    props.onChanged()
  }

  async function requestDelete(cat: Category) {
    if (props.mutatingDisabled || cat.id == null) return
    const count = await props.db.exercises
      .where('categoryId')
      .equals(cat.id)
      .count()
    if (count === 0) {
      await categoriesRepo.deleteCategory(props.db, cat.id)
      props.onChanged()
      return
    }
    setDeleteHasChildren(true)
    setPendingDelete(cat)
  }

  async function confirmDelete() {
    if (!pendingDelete?.id || props.mutatingDisabled) return
    await categoriesRepo.deleteCategory(props.db, pendingDelete.id)
    setPendingDelete(null)
    props.onChanged()
  }

  async function move(index: number, dir: -1 | 1) {
    if (props.mutatingDisabled) return
    const next = index + dir
    if (next < 0 || next >= props.categories.length) return
    const ids = props.categories.map((c) => c.id!)
    ;[ids[index], ids[next]] = [ids[next], ids[index]]
    await categoriesRepo.reorderCategories(props.db, ids)
    props.onChanged()
  }

  return (
    <aside className="library-categories">
      <div className="library-panel-header">
        <div>
          <p className="panel-kicker">CATEGORIES</p>
          <h2>分类</h2>
        </div>
        <button
          type="button"
          className="button-primary"
          disabled={props.mutatingDisabled}
          onClick={() => setAdding(true)}
        >
          添加分类
        </button>
      </div>

      {adding ? (
        <div className="library-inline-form">
          <label>
            分类名称
            <input
              type="text"
              value={newName}
              disabled={props.mutatingDisabled}
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <div className="library-inline-actions">
            <button type="button" onClick={() => setAdding(false)}>
              取消
            </button>
            <button
              type="button"
              disabled={props.mutatingDisabled || !newName.trim()}
              onClick={handleAdd}
            >
              保存
            </button>
          </div>
        </div>
      ) : null}

      <ul className="library-category-list">
        {props.categories.map((cat, index) => (
          <li
            key={cat.id}
            className={
              cat.id === props.selectedId ? 'selected' : undefined
            }
          >
            {renamingId === cat.id ? (
              <div className="library-inline-form">
                <label>
                  分类名称
                  <input
                    type="text"
                    value={renameValue}
                    disabled={props.mutatingDisabled}
                    onChange={(e) => setRenameValue(e.target.value)}
                  />
                </label>
                <div className="library-inline-actions">
                  <button type="button" onClick={() => setRenamingId(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={props.mutatingDisabled || !renameValue.trim()}
                    onClick={() => handleRename(cat.id!)}
                  >
                    保存
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="library-category-select"
                  aria-pressed={cat.id === props.selectedId}
                  onClick={() => props.onSelect(cat.id!)}
                >
                  <span>{[cat.emoji, cat.name].filter(Boolean).join(' ')}</span>
                  <span className="category-select-hint">管理分类</span>
                </button>
                <div className="library-category-actions">
                  <button
                    type="button"
                    disabled={props.mutatingDisabled || index === 0}
                    onClick={() => move(index, -1)}
                    aria-label="上移分类"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={
                      props.mutatingDisabled ||
                      index === props.categories.length - 1
                    }
                    onClick={() => move(index, 1)}
                    aria-label="下移分类"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    disabled={props.mutatingDisabled}
                    onClick={() => {
                      setRenamingId(cat.id!)
                      setRenameValue(cat.name)
                    }}
                  >
                    重命名
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={props.mutatingDisabled}
                    onClick={() => requestDelete(cat)}
                  >
                    删除
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={pendingDelete != null && deleteHasChildren}
        title="删除分类"
        message="分类下仍有动作，删除后不可恢复。是否继续？"
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </aside>
  )
}
