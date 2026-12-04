import type { Metadata } from 'next'
import './layout.css'
import './winter-ui.css'
import QueryProvider from './QueryProvider'
import DeferredClarity from '@/components/common/analytics/DeferredClarity'
import AuthExpiredModal from '@/components/auth/AuthExpiredModal'

export const metadata: Metadata = {
  title: '바꾸까',
  description: '생활권 물물교환 서비스',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" data-theme="winter">
      <body>
        <DeferredClarity />
        <div className="app-shell">
          <main className="app-content">
            <QueryProvider>
              { <AuthExpiredModal>{children}</AuthExpiredModal> }
            </QueryProvider>
          </main>
        </div>
      </body>
    </html>
  )
}
