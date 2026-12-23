import { Link, Outlet } from '@tanstack/react-router'

export function AuthLayout() {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, oklch(0.7 0.1 260 / 0.06) 0%, transparent 60%)',
        }}
      />

      <div className="relative w-full max-w-[380px]">
        <Link
          to="/"
          className="mb-10 inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-foreground text-[13px] font-bold text-background">
            R
          </div>
          Research Agent
        </Link>

        <Outlet />

        <div className="mt-9 text-center">
          <Link to="/evaluation" className="text-sm text-muted-foreground hover:text-foreground">
            查看证据评测实验室 →
          </Link>
          <Link
            to="/field"
            className="block mt-3 text-sm text-muted-foreground hover:text-foreground"
          >
            对比研究质量 →
          </Link>
        </div>
      </div>
    </div>
  )
}
