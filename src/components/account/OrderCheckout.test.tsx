import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OrderCheckout } from './OrderCheckout'
const order = {
  id: 'order',
  planId: 'monthly',
  amount: 1000,
  currency: 'CNY',
  months: 1,
  status: 'pending' as const,
  environment: 'mock' as const,
  codeUrl: 'mock://local-payment',
  createdAt: Date.now(),
  expiresAt: Date.now() + 900000,
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows the expiry of a live payment code', async () => {
  render(
    <OrderCheckout
      order={{
        ...order,
        environment: 'live',
        codeUrl: 'weixin://wxpay/bizpayurl?pr=test',
      }}
      onPaid={() => {}}
      onClose={() => {}}
    />,
  )
  expect(await screen.findByText(/二维码有效期至/)).toBeInTheDocument()
})

it('resumes only one polling loop after visibility changes while a request is pending', async () => {
  vi.useFakeTimers()
  let hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  let resolve!: (response: Response) => void
  const fetch = vi.fn(
    () =>
      new Promise<Response>((r) => {
        resolve = r
      }),
  )
  vi.stubGlobal('fetch', fetch)
  render(<OrderCheckout order={order} onPaid={() => {}} onClose={() => {}} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000)
  })
  expect(fetch).toHaveBeenCalledTimes(1)
  act(() => {
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await act(async () => {
    resolve(new Response(JSON.stringify(order)))
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000)
  })
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('does not regress a confirmed payment when an older poll completes later', async () => {
  vi.useFakeTimers()
  let resolve!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/mock-confirm')
        ? new Response(JSON.stringify({ ...order, status: 'paid' }))
        : new Promise<Response>((r) => {
            resolve = r
          }),
    ),
  )
  render(<OrderCheckout order={order} onPaid={() => {}} onClose={() => {}} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000)
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '模拟支付成功' }))
  })
  expect(screen.getByText('支付已确认')).toBeInTheDocument()
  await act(async () => {
    resolve(new Response(JSON.stringify(order)))
  })
  expect(screen.getByText('支付已确认')).toBeInTheDocument()
})
it('stops polling after unmount and never treats a displayed code as success', async () => {
  vi.useFakeTimers()
  const paid = vi.fn()
  let calls = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      calls++
      return new Response(JSON.stringify(order))
    }),
  )
  const view = render(
    <OrderCheckout order={order} onPaid={paid} onClose={() => {}} />,
  )
  expect(screen.getByText('等待支付确认')).toBeInTheDocument()
  expect(paid).not.toHaveBeenCalled()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000)
  })
  expect(calls).toBe(1)
  view.unmount()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000)
  })
  expect(calls).toBe(1)
})
