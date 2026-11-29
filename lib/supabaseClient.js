import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

// 浏览器端使用匿名密钥（可公开），真正的权限由数据库 RLS 控制
export const supabase = url && anonKey ? createClient(url, anonKey) : null
