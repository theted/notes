import React from 'react';
import { cn } from '../lib/utils';

type Look = 'solid' | 'plain' | 'danger' | 'cloth';

const looks: Record<Look, string> = {
  solid: 'bg-petrol text-page hover:bg-petrol/88',
  plain: 'text-ink hover:bg-sunk active:bg-line',
  danger: 'bg-danger text-page hover:bg-danger/88',
  // On the cover
  cloth: 'text-cloth-soft hover:bg-white/10 hover:text-cloth-ink',
};

type Props = React.ComponentProps<'button'> & { look?: Look; square?: boolean };

const Button = ({
  look = 'plain',
  square = false,
  className,
  type = 'button',
  ...props
}: Props) => (
  <button
    type={type}
    className={cn(
      'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg text-[0.9375rem] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
      square ? 'w-10' : 'px-3.5',
      looks[look],
      className,
    )}
    {...props}
  />
);

export default Button;
