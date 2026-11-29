import './globals.css'

export const metadata = {
  title: '智能报修小助手',
  description: '办公区设备报修与 AI 排查建议',
}

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen">{children}</body>
    </html>
  )
}
