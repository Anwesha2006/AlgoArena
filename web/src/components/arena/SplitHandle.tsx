import { type RefObject, useRef } from 'react';
import s from './Arena.module.css';

type SplitProps = {
  parent: RefObject<HTMLElement | null>;
  axis: 'vertical' | 'horizontal';
  min: number;
  max: number;
  value: number;
  setValue: (next: number) => void;
  label: string;
};

export function SplitHandle({ parent, axis, min, max, value, setValue, label }: SplitProps) {
  const origin = useRef({ offset: 0, value: 0 });
  const vertical = axis === 'vertical';
  const move = (n: number) => setValue(Math.min(max, Math.max(min, Math.round(n))));

  return (
    <div
      className={vertical ? s.colHandle : s.rowHandle}
      role="separator"
      aria-label={label}
      aria-orientation={axis}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={value + '%'}
      tabIndex={0}
      onKeyDown={(event) => {
        const decrease = vertical ? 'ArrowLeft' : 'ArrowUp';
        const increase = vertical ? 'ArrowRight' : 'ArrowDown';
        if (event.key === increase) move(value + 3);
        else if (event.key === decrease) move(value - 3);
        else if (event.key === 'Home') move(min);
        else if (event.key === 'End') move(max);
        else return;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        origin.current = { offset: vertical ? event.clientX : event.clientY, value };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId) || !parent.current) return;
        const rect = parent.current.getBoundingClientRect();
        const offset = (vertical ? event.clientX : event.clientY) - origin.current.offset;
        move(origin.current.value + (100 * offset) / (vertical ? rect.width : rect.height));
      }}
    />
  );
}
