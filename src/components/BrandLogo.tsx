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
    <svg
      viewBox="0 0 100 84"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Upper vertical stem of K */}
      <path d="M12 18H23.5V41.5L12 30Z" fill="#0B1C36" />
      {/* Lower-right leg of K */}
      <path d="M30.5 57L38 48.5L54 73H42L30.5 57Z" fill="#0B1C36" />
      {/* Geometric 9 */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M66.5 17.5C55.2 17.5 46.5 25.6 46.5 36.2C46.5 46.6 54.6 54.4 64.8 54.4C67.4 54.4 69.6 53.9 71.4 53L58.5 73H70.8L83.2 51.4C85.4 47.4 86.5 42.3 86.5 36.6C86.5 25.6 78 17.5 66.5 17.5ZM66.5 27.6C71.5 27.6 75.1 31.3 75.1 36.1C75.1 40.9 71.5 44.6 66.5 44.6C61.5 44.6 57.9 40.9 57.9 36.1C57.9 31.3 61.5 27.6 66.5 27.6Z"
        fill="#0B1C36"
      />
      {/* Emerald checkmark slicing K */}
      <path d="M12 34.5L24.5 46.5L65.5 6L30.2 55.2L12 73V34.5Z" fill="#008648" />
    </svg>
  );
}

export function BrandLogo({
  className = '',
  size = 'md',
  showWordmark = false,
}: BrandLogoProps) {
  const boxSize =
    size === 'lg'
      ? 'w-11 h-11 p-1.5 rounded-xl'
      : size === 'sm'
        ? 'w-8 h-8 p-1 rounded-lg'
        : 'w-9 h-9 p-1 rounded-lg';

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className={`${boxSize} bg-white border border-slate-200/80 shadow-xs flex items-center justify-center shrink-0`}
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
