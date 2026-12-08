import { cn } from "@/lib/utils";

interface EnquLogoProps {
  size?: number;
  className?: string;
}

export function EnquLogo({ size = 36, className }: EnquLogoProps) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/images/enqu-made-logo.jpg"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      className={cn(
        "shrink-0 rounded-full bg-white object-cover ring-1 ring-[var(--sand-dark)] shadow-2xs",
        className
      )}
    />
  );
}
