import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { OfflineDemoPage } from '#/features/demo/components/OfflineDemoPage'
import { isAuthenticated } from '#/lib/auth'

export const Route = createFileRoute('/demo')({
  component: DemoRoute,
})

function DemoRoute() {
  const navigate = useNavigate()

  return (
    <OfflineDemoPage
      onExit={() => {
        void navigate({ to: isAuthenticated() ? '/research' : '/login' })
      }}
    />
  )
}
