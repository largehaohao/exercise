import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createOrder,
  getMembership,
  getPlans,
  listOrders,
  price,
  type Membership,
  type Order,
  type PlansResponse,
} from '../../api/billing'
import { getStoredToken } from '../../api/client'
import { activeUserId } from '../../db/scopedDb'
import { OrderCheckout, orderLabel } from './OrderCheckout'
import './account.css'

export function MembershipPanel({ userID }: { userID: number }) {
  return <MembershipContent key={userID} userID={userID} />
}
function MembershipContent({ userID }: { userID: number }) {
  const [membership, setMembership] = useState<Membership | null>(null)
  const [plans, setPlans] = useState<PlansResponse | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [selected, setSelected] = useState<Order | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const purchase = useRef<AbortController | null>(null)
  const locked = useRef(false)
  const initialToken = useRef(getStoredToken())
  const load = useCallback(async () => {
    request.current?.abort()
    const c = new AbortController()
    request.current = c
    try {
      const [m, p, o] = await Promise.all([
        getMembership(c.signal),
        getPlans(c.signal),
        listOrders(undefined, c.signal),
      ])
      if (
        c.signal.aborted ||
        activeUserId() !== userID ||
        getStoredToken() !== initialToken.current
      )
        return
      if (
        !Array.isArray(p.plans) ||
        !Array.isArray(o.orders) ||
        !['none', 'active', 'expired'].includes(m.status)
      )
        throw new Error('暂无法确认会员状态')
      setMembership(m)
      setPlans(p)
      setOrders(o.orders)
      setError('')
    } catch (e) {
      if (!c.signal.aborted) {
        setMembership(null)
        setPlans(null)
        setError(e instanceof Error ? e.message : '暂无法确认会员状态')
      }
    }
  }, [userID])
  useEffect(() => {
    void load()
    return () => {
      request.current?.abort()
      purchase.current?.abort()
    }
  }, [load])
  async function buy(planId: string) {
    if (
      locked.current ||
      activeUserId() !== userID ||
      getStoredToken() !== initialToken.current
    )
      return
    locked.current = true
    setBusy(true)
    setError('')
    const c = new AbortController()
    purchase.current = c
    try {
      const keyName = `membership-purchase-${userID}-${planId}`
      let key = sessionStorage.getItem(keyName)
      if (!key) {
        key = crypto.randomUUID()
        sessionStorage.setItem(keyName, key)
      }
      const o = await createOrder(planId, key, c.signal)
      if (
        c.signal.aborted ||
        activeUserId() !== userID ||
        getStoredToken() !== initialToken.current
      )
        return
      setSelected(o)
      sessionStorage.removeItem(keyName)
      setOrders((prev) => [o, ...prev.filter((v) => v.id !== o.id)])
    } catch (e) {
      if (!c.signal.aborted)
        setError(
          e instanceof Error ? e.message : '下单结果待确认，请重试或查询订单',
        )
    } finally {
      locked.current = false
      if (!c.signal.aborted) setBusy(false)
    }
  }
  return (
    <section className="account-feature membership-panel" aria-label="账号会员">
      <div className="membership-heading">
        <h3>账号会员</h3>
        <span>
          {membership?.environment === 'mock' ? '开发模拟' : '会员中心'}
        </span>
      </div>
      <p className="membership-status">
        {membership
          ? { none: '普通账号', active: '会员已开通', expired: '会员已到期' }[
              membership.status
            ]
          : '暂无法确认会员状态'}
      </p>
      {membership?.expiresAt != null && (
        <p className="muted">
          有效期至 {new Date(membership.expiresAt).toLocaleString('zh-CN')}
        </p>
      )}
      <p className="muted">
        在线私教、更多模板库：暂未开放。现有训练功能继续免费使用。
      </p>
      {selected ? (
        <OrderCheckout
          key={selected.id}
          order={selected}
          onPaid={() => void load()}
          onClose={() => {
            setSelected(null)
            void load()
          }}
        />
      ) : (
        <>
          {plans?.salesEnabled === false && (
            <p className="muted">会员售卖尚未开放</p>
          )}
          {!plans && <p className="muted">暂无法确认会员购买是否开放</p>}
          <div className="membership-plans">
            {plans?.plans.map((p) => (
              <article key={p.id} className="membership-plan">
                <h4>{p.name}</h4>
                <strong>{price(p.amount)}</strong>
                <p className="muted">
                  {p.months === 12 ? '一个自然年' : '一个自然月'}
                </p>
                <button
                  type="button"
                  disabled={
                    busy || !plans.salesEnabled || !plans.payment.available
                  }
                  onClick={() => void buy(p.id)}
                >
                  购买{p.name}
                </button>
              </article>
            ))}
          </div>
          <p className="muted">
            一次购买，到期手动续费，不自动扣款。年会员并非折扣套餐。
          </p>
          <details>
            <summary>订单记录</summary>
            {orders.length === 0 ? (
              <p className="muted">暂无订单</p>
            ) : (
              orders.map((o) => (
                <button
                  type="button"
                  className="membership-order"
                  key={o.id}
                  onClick={() => setSelected(o)}
                >
                  <span>
                    {o.months === 12 ? '年会员' : '月会员'} · {price(o.amount)}
                  </span>
                  <span>{orderLabel[o.status]}</span>
                  <small>{new Date(o.createdAt).toLocaleString('zh-CN')}</small>
                </button>
              ))
            )}
          </details>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="secondary-btn"
        disabled={busy}
        onClick={() => void load()}
      >
        刷新会员与订单
      </button>
    </section>
  )
}
