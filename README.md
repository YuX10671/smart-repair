# 智能报修小助手（smart-repair）

办公设备报修网站：登录后提交报修、同组共享进度、按状态筛选、一键获取 AI 排查建议并保存。

技术栈：Next.js（App Router）+ Tailwind CSS + Supabase（数据库 + 登录 + 行级权限）+ 兼容 OpenAI 协议的大模型接口。

## 功能范围

- **登录**：Supabase 邮箱密码登录，未登录不能读写
- **报修**：报修人 / 办公区 / 设备 / 故障描述，必填校验
- **状态**：待处理 → 处理中 → 已完成，可随时切换
- **筛选**：全部 / 待处理 / 处理中 / 已完成
- **同组共享**：两个测试账号同属一个小组，互相能看到并修改同一批报修
- **AI 建议**：详情页点击按钮，根据该报修的设备与描述生成 3 条自查建议，写入数据库，刷新或另一账号打开仍可见

## 目录

```
smart-repair/
├── app/
│   ├── page.jsx             主界面（登录、表单、列表、详情、筛选）
│   ├── layout.jsx
│   ├── globals.css
│   └── api/advice/route.js  AI 建议接口（服务端调用模型 + 写库）
├── lib/supabaseClient.js    浏览器端 Supabase 客户端
├── supabase/schema.sql      建表 + RLS 权限 + 默认小组
└── .env.example
```

## 本地运行

```bash
npm install
cp .env.example .env.local   # 填入真实配置
npm run dev                  # http://localhost:3002
```

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 项目地址（前端可见） |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 匿名密钥（前端可见，权限靠 RLS 控制） |
| `SUPABASE_SERVICE_ROLE_KEY` | 服务端密钥，AI 接口校验用户与写建议用，**不可公开** |
| `DASHSCOPE_API_KEY` / `DEEPSEEK_API_KEY` | AI 服务密钥，仅服务端使用 |
| `MOCK_AI` | 本地无额度时用模拟建议联调，线上必须为 false |

## 数据库与权限设计

- `groups`：小组；`profiles`：把登录用户绑定到小组
- `reports`：报修单，带 `group_id`；`advice`：AI 建议，挂在报修单上
- 四张表全部开启 RLS：同组才能读写报修与建议，未登录（`anon`）一律拒绝
- 客户端用匿名密钥，权限由 RLS 兜底；服务端接口用 service_role，但先校验访问令牌与小组归属

## 部署

1. 推到 GitHub
2. Vercel 导入，Framework 选 Next.js
3. 环境变量填入与本地一致（`MOCK_AI=false`）
4. 部署完成，得到正式网址
