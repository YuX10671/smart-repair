'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const STATUSES = ['待处理', '处理中', '已完成']
const FILTERS = ['全部', ...STATUSES]
const statusStyle = {
  待处理: 'bg-amber-50 text-amber-700 border-amber-200',
  处理中: 'bg-blue-50 text-brand-600 border-blue-200',
  已完成: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

function Field({ label, error, children }) {
  return (
    <div>
      <label className="block text-xs text-slate-500 mb-1">{label}</label>
      {children}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}

export default function Page() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [reports, setReports] = useState([])
  const [adviceMap, setAdviceMap] = useState({})
  const [filter, setFilter] = useState('全部')
  const [expanded, setExpanded] = useState(null)
  const [form, setForm] = useState({ requester: '', area: '', device: '', description: '' })
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [adviceLoading, setAdviceLoading] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')

  const ready = Boolean(supabase)

  useEffect(() => {
    if (!ready) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (data.session?.user) loadUser(data.session.user.id)
    })
    const sub = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      if (s?.user) loadUser(s.user.id)
      else {
        setProfile(null)
        setReports([])
        setAdviceMap({})
      }
    })
    return () => sub.data.subscription.unsubscribe()
  }, [ready])

  async function loadUser(userId) {
    const { data } = await supabase.from('profiles').select('display_name, group_id').eq('id', userId).single()
    setProfile(data || null)
    await loadReports()
  }

  async function loadReports() {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) {
      setNotice(`读取报修失败：${error.message}`)
      return
    }
    setReports(data || [])

    const { data: adviceRows } = await supabase.from('advice').select('report_id, content').order('id')
    const grouped = {}
    ;(adviceRows || []).forEach((row) => {
      grouped[row.report_id] = [...(grouped[row.report_id] || []), row.content]
    })
    setAdviceMap(grouped)
  }

  async function login(e) {
    e.preventDefault()
    setLoginError('')
    if (!email.trim() || !password) {
      setLoginError('请填写邮箱和密码')
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setLoginError(error.message === 'Invalid login credentials' ? '邮箱或密码不正确' : error.message)
  }

  async function logout() {
    await supabase.auth.signOut()
    setNotice('')
  }

  async function submitReport(e) {
    e.preventDefault()
    const errs = {}
    if (!form.requester.trim()) errs.requester = '请填写报修人姓名'
    if (!form.area.trim()) errs.area = '请填写办公区'
    if (!form.device.trim()) errs.device = '请填写设备名称'
    if (!form.description.trim()) errs.description = '请填写故障描述'
    setErrors(errs)
    if (Object.keys(errs).length) return

    if (!profile?.group_id) {
      setNotice('当前账号还没有绑定小组，请联系管理员')
      return
    }

    setBusy(true)
    const { error } = await supabase.from('reports').insert({
      group_id: profile.group_id,
      requester: form.requester.trim(),
      area: form.area.trim(),
      device: form.device.trim(),
      description: form.description.trim(),
      status: '待处理',
      created_by: session.user.id,
    })
    setBusy(false)
    if (error) {
      setNotice(`提交失败：${error.message}`)
      return
    }
    setForm({ requester: '', area: '', device: '', description: '' })
    setNotice('报修已提交，同组同事刷新后即可看到')
    await loadReports()
  }

  async function changeStatus(report, status) {
    const { error } = await supabase.from('reports').update({ status }).eq('id', report.id)
    if (error) {
      setNotice(`状态更新失败：${error.message}`)
      return
    }
    setNotice(`「${report.device}」已改为${status}`)
    await loadReports()
  }

  async function getAdvice(report) {
    setAdviceLoading(report.id)
    setNotice('')
    try {
      const token = session?.access_token
      const res = await fetch('/api/advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reportId: report.id }),
      })
      const data = await res.json()
      if (!res.ok) {
        setNotice(data.error || '暂时无法获取建议，请稍后重试')
      } else {
        setAdviceMap((m) => ({ ...m, [report.id]: data.advice }))
        setNotice(data.cached ? '已显示已保存的排查建议' : '已生成三条排查建议并保存')
      }
    } catch (e) {
      setNotice(`暂时无法获取建议：${e.message}`)
    } finally {
      setAdviceLoading(null)
    }
  }

  const visible = useMemo(
    () => (filter === '全部' ? reports : reports.filter((r) => r.status === filter)),
    [reports, filter]
  )

  const counts = useMemo(
    () => ({
      全部: reports.length,
      待处理: reports.filter((r) => r.status === '待处理').length,
      处理中: reports.filter((r) => r.status === '处理中').length,
      已完成: reports.filter((r) => r.status === '已完成').length,
    }),
    [reports]
  )

  if (!ready) {
    return (
      <main className="max-w-3xl mx-auto p-10">
        <div className="bg-white rounded-2xl shadow p-6 text-sm text-red-600">
          缺少 Supabase 配置：请在 .env.local 或 Vercel 环境变量中填写 NEXT_PUBLIC_SUPABASE_URL 与
          NEXT_PUBLIC_SUPABASE_ANON_KEY。
        </div>
      </main>
    )
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8">
      <header className="text-center mb-6">
        <h1 className="text-2xl font-bold text-brand-700">智能报修小助手</h1>
        <p className="text-sm text-slate-500 mt-1">填写设备故障 · 同组共享进度 · AI 给三条排查建议</p>
      </header>

      {!session ? (
        <section className="bg-white rounded-2xl shadow p-6 max-w-md mx-auto">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">登录后使用</h2>
          <form onSubmit={login} className="space-y-3">
            <Field label="邮箱">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white focus:border-brand-500 outline-none"
                placeholder="a@smart-repair.test"
              />
            </Field>
            <Field label="密码">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white focus:border-brand-500 outline-none"
                placeholder="123456"
              />
            </Field>
            {loginError && <p className="text-sm text-red-600">{loginError}</p>}
            <button
              type="submit"
              className="w-full bg-brand-500 hover:bg-brand-600 text-white rounded-lg py-2.5 text-sm font-medium"
            >
              登录
            </button>
          </form>
          <p className="text-xs text-slate-400 mt-4">
            测试账号：a@smart-repair.test / b@smart-repair.test，密码均为 123456（同组，互相可见）
          </p>
        </section>
      ) : (
        <>
          <section className="bg-white rounded-2xl shadow p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600">
              当前账号：<span className="font-medium text-slate-800">{profile?.display_name || session.user.email}</span>
              <span className="ml-2 text-xs text-slate-400">{session.user.email}</span>
            </div>
            <button onClick={logout} className="text-xs border border-slate-200 rounded-full px-3 py-1 text-slate-500">
              退出登录
            </button>
          </section>

          <section className="bg-white rounded-2xl shadow p-5 mb-5">
            <h2 className="text-base font-semibold mb-4 text-brand-700">新建报修</h2>
            <form onSubmit={submitReport} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="报修人" error={errors.requester}>
                  <input
                    value={form.requester}
                    onChange={(e) => setForm({ ...form, requester: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white outline-none"
                    placeholder="测试姓名"
                  />
                </Field>
                <Field label="办公区" error={errors.area}>
                  <input
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white outline-none"
                    placeholder="如：三楼东区"
                  />
                </Field>
                <Field label="设备" error={errors.device}>
                  <input
                    value={form.device}
                    onChange={(e) => setForm({ ...form, device: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white outline-none"
                    placeholder="如：打印机"
                  />
                </Field>
              </div>
              <Field label="故障描述" error={errors.description}>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50 focus:bg-white outline-none resize-y"
                  placeholder="发生了什么、希望恢复正常的状态"
                />
              </Field>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="bg-brand-500 hover:bg-brand-600 disabled:bg-blue-300 text-white rounded-lg px-5 py-2 text-sm font-medium"
                >
                  {busy ? '提交中…' : '提交报修'}
                </button>
                {notice && <span className="text-xs text-slate-500">{notice}</span>}
              </div>
            </form>
          </section>

          <section className="flex gap-2 mb-4 flex-wrap">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`text-sm rounded-full px-4 py-1.5 border transition ${
                  filter === f
                    ? 'bg-brand-500 text-white border-brand-500'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-brand-500'
                }`}
              >
                {f}（{counts[f]}）
              </button>
            ))}
          </section>

          <section className="space-y-3">
            {visible.length === 0 && (
              <div className="bg-white rounded-2xl shadow p-10 text-center text-sm text-slate-400">
                当前没有符合条件的报修
              </div>
            )}
            {visible.map((r) => (
              <article key={r.id} className="bg-white rounded-2xl shadow overflow-hidden">
                <button
                  onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                  className="w-full text-left px-5 py-4 flex flex-wrap items-center gap-3"
                >
                  <span className={`text-xs border rounded-full px-2.5 py-0.5 ${statusStyle[r.status] || ''}`}>
                    {r.status}
                  </span>
                  <span className="font-medium text-slate-800">{r.device}</span>
                  <span className="text-sm text-slate-500">{r.area}</span>
                  <span className="text-sm text-slate-400 truncate flex-1">{r.description}</span>
                  <span className="text-xs text-slate-400">{r.requester}</span>
                </button>

                {expanded === r.id && (
                  <div className="px-5 pb-5 border-t border-slate-100 pt-4 space-y-4">
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">{r.description}</p>
                    <p className="text-xs text-slate-400">
                      报修人：{r.requester} · 提交时间：{new Date(r.created_at).toLocaleString('zh-CN')}
                    </p>

                    <div className="flex flex-wrap gap-2">
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          onClick={() => changeStatus(r, s)}
                          className={`text-xs rounded-lg px-3 py-1.5 border ${
                            r.status === s
                              ? 'bg-brand-500 text-white border-brand-500'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-brand-500'
                          }`}
                        >
                          标为{s}
                        </button>
                      ))}
                    </div>

                    <div className="rounded-xl bg-brand-50 border border-blue-100 p-4">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-semibold text-brand-700">AI 排查建议</h3>
                        <button
                          onClick={() => getAdvice(r)}
                          disabled={adviceLoading === r.id}
                          className="text-xs bg-brand-500 hover:bg-brand-600 disabled:bg-blue-300 text-white rounded-lg px-3 py-1.5"
                        >
                          {adviceLoading === r.id ? '正在生成…' : adviceMap[r.id]?.length ? '重新查看' : '获取建议'}
                        </button>
                      </div>
                      {adviceMap[r.id]?.length ? (
                        <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside">
                          {adviceMap[r.id].map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-slate-400">
                          还没有建议。点击按钮后，系统会结合设备与故障描述生成三条自查建议，并保存到数据库。
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-2">建议仅供参考，涉及带电拆机等操作请联系专业维修。</p>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </section>
        </>
      )}

      <footer className="text-center text-xs text-slate-400 mt-10">
        智能报修小助手 · Next.js + Tailwind + Supabase + AI
      </footer>
    </main>
  )
}
