import { GlassButton } from "@/components/liquid-glass/glass-button";
import { useI18n } from "@/lib/i18n";

export default function GenerateExampleButton({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();

  return (
    <GlassButton
      type="button"
      material="tinted"
      size="xl"
      className="example-button"
      onClick={onClick}
      iconPosition="start"
      icon={
        <svg viewBox="0 0 26 26" aria-hidden="true">
          <g transform="rotate(-14 13 13)" fill="currentColor">
            <rect x="2" y="2" width="22" height="22" rx="5" />
            <g fill="var(--red)">
              <circle cx="8" cy="8" r="1.8" />
              <circle cx="18" cy="8" r="1.8" />
              <circle cx="13" cy="13" r="1.8" />
              <circle cx="8" cy="18" r="1.8" />
              <circle cx="18" cy="18" r="1.8" />
            </g>
          </g>
        </svg>
      }
    >
      {t.common.generateExample}
    </GlassButton>
  );
}
