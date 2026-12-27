import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

afterEach(() => vi.restoreAllMocks())

function Broken(): never {
  throw new Error('chunk failed')
}

it('keeps the rest of the app when one part fails', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <>
      <p>今日训练</p>
      <ErrorBoundary part="账号面板">
        <Broken />
      </ErrorBoundary>
    </>,
  )
  expect(screen.getByText('今日训练')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('账号面板没能打开')
  expect(screen.getByRole('button', { name: '刷新页面' })).toBeInTheDocument()
})
