import * as React from 'react';
import {Slot} from '@radix-ui/react-slot';
import {cva, type VariantProps} from 'class-variance-authority';
import {clsx} from 'clsx';
import {twMerge} from 'tailwind-merge';

/**
 * The app's one button (docs/guide/design-system.md, Parts). Four variants, each with hover, pressed and disabled states:
 * primary (gold, one per screen), secondary (outlined), quiet (text only) and destructive (takes points or access away).
 */
const variants = cva('button', {
  variants: {
    variant: {
      primary: 'button-primary',
      secondary: 'button-secondary',
      quiet: 'button-quiet',
      destructive: 'button-destructive',
    },
  },
  defaultVariants: {variant: 'primary'},
});

export function Button({className, variant, asChild = false, ...props}: React.ComponentProps<'button'> & VariantProps<typeof variants> & {asChild?: boolean}) {
  const Component = asChild ? Slot : 'button';
  return <Component className={twMerge(clsx(variants({variant}), className))} {...props} />;
}

