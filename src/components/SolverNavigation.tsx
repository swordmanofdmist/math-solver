import Link from "next/link";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { useI18n } from "@/lib/i18n";

type SolverLink = {
  href: string;
  label: string;
};

type SolverNavigationProps = {
  previous: SolverLink;
  next: SolverLink;
};

// The clear lenses refract these curves against the otherwise plain page.
function Curve({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg className="solver-curve" viewBox="0 0 240 88" aria-hidden="true">
      <g transform={mirrored ? "translate(240 0) scale(-1 1)" : undefined}>
        <path
          d="M-4 80 Q28 -9 92 60 T198 58 Q217 34 240 48"
          stroke="#d69547"
          strokeWidth="2"
        />
        <path
          d="M-4 74 C48 22 89 100 150 52 S208 32 240 42"
          stroke="#bc3245"
          strokeWidth="2.5"
        />
        <circle cx="150" cy="52" r="4" fill="#bc3245" />
      </g>
    </svg>
  );
}

function SolverButton({ href, label, previous = false }: SolverLink & { previous?: boolean }) {
  return (
    <GlassButton
      asChild
      className="solver-side-button"
      size="lg"
      material="clear"
      tint={0.54}
      iconPosition={previous ? "start" : "end"}
      icon={
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={previous ? "M20 12H4m7-7-7 7 7 7" : "M4 12h16m-7-7 7 7-7 7"} />
        </svg>
      }
    >
      <Link href={href}>{label}</Link>
    </GlassButton>
  );
}

export default function SolverNavigation({
  previous,
  next,
}: SolverNavigationProps) {
  const { t } = useI18n();

  return (
    <nav className="solver-side-nav" aria-label={t.common.switchSolver}>
      <Curve />
      <Curve mirrored />
      <SolverButton {...previous} previous />
      <SolverButton {...next} />
    </nav>
  );
}
