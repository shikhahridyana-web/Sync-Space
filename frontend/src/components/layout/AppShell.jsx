import { Outlet } from 'react-router-dom'
import { ColdStartBanner } from '../common/ColdStartBanner.jsx'
import { ToastViewport } from '../common/ToastViewport.jsx'
import { BottomNavBar } from './BottomNavBar.jsx'
import { TopAppHeader } from './TopAppHeader.jsx'

/**
 * Mobile-first global layout shell (max-w-md centered on desktop, full-bleed on phones).
 * Bottom padding of 96px reserves space for the 68px nav bar plus its 22px ocean-wave crest.
 */
export function AppShell({ topSlot = null }) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <TopAppHeader />
      <ColdStartBanner stickyTopClass="top-[84px]" />
      {topSlot}
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-[96px]">
        <Outlet />
      </main>
      <BottomNavBar />
      <ToastViewport />
    </div>
  )
}
