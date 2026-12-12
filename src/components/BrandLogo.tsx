const OFFICIAL_LOGO_SRC = '/assets/aistudio/K9taxcare_Official_Logo_054557dd.png';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export function BrandLogoMark({
  className = 'w-8 h-8',
}: {
  className?: string;
}) {
  return (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt="K9 Tax Care logo"
      className={`object-contain select-none ${className}`}
      draggable={false}
    />
  );
}

export function BrandLogo({
  className = '',
  size = 'md',
  showWordmark = false,
}: BrandLogoProps) {
  const boxSize =
    size === 'lg'
      ? 'w-12 h-12 p-1.5 rounded-xl'
      : size === 'sm'
        ? 'w-9 h-9 p-1 rounded-lg'
        : 'w-11 h-11 p-1 rounded-xl';

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className={`${boxSize} bg-white border border-slate-200/80 shadow-xs flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <BrandLogoMark className="w-full h-full" />
      </span>
      {showWordmark && (
        <div className="min-w-0 leading-tight">
          <div className="font-display font-extrabold tracking-tight text-[#0B1C36] dark:text-white text-base">
            K9 TAX CARE
          </div>
          <div className="text-[10px] font-semibold text-[#008648] dark:text-teal-400 tracking-wide">
            Billing · Returns · Tax Care
          </div>
        </div>
      )}
    </div>
  );
}
