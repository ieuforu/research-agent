import { createFileRoute } from '@tanstack/react-router'
import { FieldPage } from '#/features/field/FieldPage'
export const Route = createFileRoute('/field')({ component: FieldPage })
