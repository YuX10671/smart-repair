import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const dashKey = process.env.DASHSCOPE_API_KEY
const dsKey = process.env.DEEPSEEK_API_KEY
const mock = process.env.MOCK_AI === 'true'

function admin() {
  return createClient(url, serviceKey, { auth: { persistSession: false } })
}

// 调模型（OpenAI 兼容接口），返回三条建议
async function generateAdvice(report) {
  if (mock) {
    return [
      `先确认${report.device}的电源线和插排是否插紧，电源指示灯是否亮起。`,
      `重启${report.device}，等待 30 秒后再操作，观察故障是否仍然出现。`,
      `若问题仍在，记录故障出现的时间与操作，联系 IT 报修并说明「${report.area}」的具体位置。`,
    ]
  }

  const providers = []
  if (dashKey) {
    providers.push({
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      key: dashKey,
      model: process.env.QWEN_MODEL || 'qwen-plus',
    })
  }
  if (dsKey) {
    providers.push({
      base: 'https://api.deepseek.com/v1',
      key: dsKey,
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    })
  }
  if (!providers.length) throw new Error('未配置任何 AI 服务密钥')

  const prompt = `你是办公设备报修助手。办公区：${report.area}；设备：${report.device}；故障描述：${report.description}。
请给出 3 条通俗、可自查的排查建议，每条一行，以 1. 2. 3. 开头，不超过 60 字，不要涉及带电拆机等危险操作。`

  let lastError = 'AI 服务暂时不可用'
  for (const p of providers) {
    try {
      const res = await fetch(`${p.base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.5,
        }),
      })
      if (!res.ok) {
        lastError = `模型返回 ${res.status}`
        continue
      }
      const data = await res.json()
      const text = data?.choices?.[0]?.message?.content || ''
      const lines = text
        .split('\n')
        .map((l) => l.replace(/^\s*\d+[.、)]\s*/, '').trim())
        .filter(Boolean)
      if (lines.length >= 3) return lines.slice(0, 3)
      if (lines.length) return lines
      lastError = '模型返回内容为空'
    } catch (e) {
      lastError = e.message
    }
  }
  throw new Error(lastError)
}

export async function POST(req) {
  try {
    if (!url || !serviceKey) {
      return NextResponse.json({ error: '服务端未配置数据库密钥' }, { status: 500 })
    }
    const { reportId } = await req.json()
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const db = admin()
    const { data: auth } = await db.auth.getUser(token)
    const user = auth?.user
    if (!user) return NextResponse.json({ error: '登录已失效，请重新登录' }, { status: 401 })

    const { data: profile } = await db.from('profiles').select('group_id').eq('id', user.id).single()
    if (!profile?.group_id) return NextResponse.json({ error: '账号未绑定小组' }, { status: 403 })

    const { data: report } = await db.from('reports').select('*').eq('id', reportId).single()
    if (!report) return NextResponse.json({ error: '报修单不存在' }, { status: 404 })
    if (report.group_id !== profile.group_id) {
      return NextResponse.json({ error: '无权访问该报修单' }, { status: 403 })
    }

    // 已生成过就直接返回，避免重复消耗额度
    const { data: existing } = await db.from('advice').select('content').eq('report_id', reportId).order('id')
    if (existing && existing.length >= 3) {
      return NextResponse.json({ advice: existing.map((a) => a.content), cached: true })
    }

    const list = await generateAdvice(report)
    const rows = list.map((content) => ({ report_id: reportId, content }))
    const { error } = await db.from('advice').insert(rows)
    if (error) {
      return NextResponse.json(
        { error: `建议已生成但保存失败：${error.message}`, advice: list },
        { status: 500 }
      )
    }
    return NextResponse.json({ advice: list, mocked: mock })
  } catch (e) {
    return NextResponse.json({ error: `暂时无法获取建议：${e.message}` }, { status: 503 })
  }
}
