import { createFileRoute, Link } from '@tanstack/react-router'
import { ResearchDetailPage } from '#/features/research/components/ResearchDetailPage'

export const Route = createFileRoute('/research/$taskId')({
  component: ResearchDetailRoute,
})

function ResearchDetailRoute() {
  const { taskId } = Route.useParams()

  return (
    <>
      <Link to="/research" className="md:hidden block pt-5 px-6 text-xs text-muted-foreground">
        ← 返回任务列表
      </Link>
      <ResearchDetailPage taskId={taskId} />
    </>
  )
}
