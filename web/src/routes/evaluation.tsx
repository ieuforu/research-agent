import { createFileRoute } from '@tanstack/react-router'
import { EvaluationPage } from '#/features/evaluation/EvaluationPage'
import { isAuthenticated } from '#/lib/auth'

export const Route = createFileRoute('/evaluation')({
  component: EvaluationRoute,
})

function EvaluationRoute() {
  return <EvaluationPage home={isAuthenticated() ? '/research' : '/demo'} />
}
