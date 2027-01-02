import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
export const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap gap-2 arena-button transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0 [&_svg]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-[var(--accent)] text-black hover:bg-[#ff8045]',
        outline: 'border border-[#49494c] bg-[#202023] text-white hover:bg-[#313134]',
        ghost: 'hover:bg-[#28282b] text-neutral-200',
        destructive: 'bg-[#522831] text-rose-100 hover:bg-[#662e38]',
      },
      size: { default: 'h-10 px-4', sm: 'h-9 px-4', lg: 'h-13 px-7 text-[15px]', icon: 'size-10' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}
