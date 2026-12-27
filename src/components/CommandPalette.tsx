import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { getDb } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import type { Exercise } from '../db/types'
import { shiftYmd, todayYmd } from '../lib/dates'
import { useMutation } from '../lib/errors'
import { isComposing } from '../lib/keyboard'
import { useModal } from '../lib/useModal'
import type { ThemeMode } from '../lib/theme'
import type { ViewId } from './AppShell'
import { Icon } from './Icon'
import { ModalPortal } from './ModalPortal'

type CommandItem = {
  id: string
  group: '导航与操作' | '快速加入今日训练'
  label: string
  hint?: string
  run: () => void | Promise<void>
}

export function CommandPalette(props: {
  open: boolean
  theme: ThemeMode
  mutatingDisabled?: boolean
  onClose: () => void
  onNavigate: (view: ViewId) => void
  onSelectDate: (date: string) => void
  onToggleTheme: () => void
  onOpenAccount: () => void
  onOpenShortcuts?: () => void
  onDataChanged: () => void
}) {
  const [query, setQuery] = useState('')
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const activeRef = useRef<HTMLButtonElement>(null)
  const modalRef = useModal(props.open, props.onClose)
  const run = useMutation()
  const listId = useId()

  useEffect(() => {
    if (!props.open) return
    setQuery('')
    setActiveIndex(0)
    let cancelled = false
    void getDb()
      .exercises.toArray()
      .then((list) => {
        if (!cancelled) setExercises(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [props.open])

  const items = useMemo<CommandItem[]>(() => {
    if (!props.open) return []
    const q = query.trim().toLocaleLowerCase('zh-CN')
    const baseActions: CommandItem[] = [
      {
        id: 'nav-today',
        group: '导航与操作',
        label: '前往今日训练',
        hint: '1',
        run: () => {
          props.onSelectDate(todayYmd())
          props.onNavigate('today')
        },
      },
      {
        id: 'nav-yesterday',
        group: '导航与操作',
        label: '查看昨天训练',
        hint: shiftYmd(todayYmd(), -1),
        run: () => {
          props.onSelectDate(shiftYmd(todayYmd(), -1))
          props.onNavigate('today')
        },
      },
      {
        id: 'nav-tomorrow',
        group: '导航与操作',
        label: '安排明天训练',
        hint: shiftYmd(todayYmd(), 1),
        run: () => {
          props.onSelectDate(shiftYmd(todayYmd(), 1))
          props.onNavigate('today')
        },
      },
      {
        id: 'nav-library',
        group: '导航与操作',
        label: '打开动作库与模板',
        hint: '2',
        run: () => props.onNavigate('library'),
      },
      {
        id: 'nav-history',
        group: '导航与操作',
        label: '打开历史统计与热力图',
        hint: '3',
        run: () => props.onNavigate('history'),
      },
      {
        id: 'toggle-theme',
        group: '导航与操作',
        label: props.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题',
        hint: 'D',
        run: () => props.onToggleTheme(),
      },
      {
        id: 'open-account',
        group: '导航与操作',
        label: '打开账号、同步与备份',
        run: () => props.onOpenAccount(),
      },
      ...(props.onOpenShortcuts
        ? [
            {
              id: 'open-shortcuts',
              group: '导航与操作' as const,
              label: '查看键盘快捷键指南',
              hint: '?',
              run: () => props.onOpenShortcuts?.(),
            },
          ]
        : []),
    ]

    const filteredActions = q
      ? baseActions.filter((a) => a.label.toLocaleLowerCase('zh-CN').includes(q))
      : baseActions

    const exerciseHits: CommandItem[] = (props.mutatingDisabled ? [] : exercises)
      .filter((ex) =>
        q
          ? ex.name.toLocaleLowerCase('zh-CN').includes(q) ||
            ex.groupLabel.toLocaleLowerCase('zh-CN').includes(q)
          : false,
      )
      .slice(0, 8)
      .map((ex) => ({
        id: `add-ex-${ex.id}`,
        group: '快速加入今日训练',
        label: `加入今日：${ex.name}`,
        hint: ex.groupLabel,
        run: async () => {
          const result = await run(
            async () => {
              const db = getDb()
              const session = await sessionsRepo.getOrCreateSession(db, todayYmd())
              return sessionsRepo.addExercisesToSession(db, session.id!, [ex.id!])
            },
            '添加动作',
            ({ added }) =>
              added ? `已将「${ex.name}」加入今日` : `「${ex.name}」已在今日训练中`,
          )
          if (!result.ok) return
          props.onSelectDate(todayYmd())
          props.onNavigate('today')
          props.onDataChanged()
        },
      }))

    return [...exerciseHits, ...filteredActions]
  }, [query, exercises, props, run])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])

  if (!props.open) return null

  function execute(item: CommandItem) {
    props.onClose()
    void item.run()
  }

  return (
    <ModalPortal>
      <div
        className="modal-backdrop command-backdrop"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onClose()
        }}
      >
        <div
          ref={modalRef}
          className="command-palette"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="快捷命令面板"
        >
          <div className="command-input-row">
            <Icon name="search" size={16} />
            <input
              data-autofocus
              type="text"
              aria-label="搜索动作或指令"
              aria-controls={listId}
              aria-activedescendant={
                items[activeIndex] ? `${listId}-${activeIndex}` : undefined
              }
              autoComplete="off"
              enterKeyHint="go"
              value={query}
              placeholder="搜索动作加入今日，或输入指令…"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (isComposing(e)) return
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActiveIndex((i) =>
                    items.length ? (i - 1 + items.length) % items.length : 0,
                  )
                } else if (e.key === 'Enter' && items[activeIndex]) {
                  e.preventDefault()
                  execute(items[activeIndex])
                }
              }}
            />
            <button
              type="button"
              className="command-esc-btn"
              onClick={props.onClose}
              aria-label="关闭命令面板"
            >
              <kbd>ESC</kbd>
            </button>
          </div>
          <ul className="command-list" role="listbox" id={listId} aria-label="搜索结果">
            {items.length === 0 ? (
              <li className="command-empty" role="presentation">没有匹配的动作或命令</li>
            ) : (
              items.map((item, idx) => {
                const showGroup = idx === 0 || items[idx - 1].group !== item.group
                return (
                  <li key={item.id} role="presentation">
                    {showGroup ? (
                      <div className="command-group-label" aria-hidden="true">
                        {item.group}
                      </div>
                    ) : null}
                    <button
                      ref={idx === activeIndex ? activeRef : undefined}
                      id={`${listId}-${idx}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={idx === activeIndex}
                      className={idx === activeIndex ? 'command-item is-active' : 'command-item'}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => execute(item)}
                    >
                      <span>{item.label}</span>
                      {item.hint ? <kbd>{item.hint}</kbd> : null}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>
      </div>
    </ModalPortal>
  )
}
