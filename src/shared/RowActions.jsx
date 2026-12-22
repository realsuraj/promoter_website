import React, { useId, useRef } from 'react';
import { EllipsisVertical } from 'lucide-react';

export default function RowActions({ label, items }) {
  const id = useId();
  const trigger = useRef(null);
  const popover = useRef(null);

  function position(event) {
    if (event.newState !== 'open') return;
    const menu = popover.current;
    const anchor = trigger.current.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const gap = 6;
    const below = anchor.bottom + gap;
    menu.style.left = Math.max(gap, Math.min(anchor.right - menu.offsetWidth, clientWidth - menu.offsetWidth - gap)) + 'px';
    menu.style.top = Math.max(gap, below + menu.offsetHeight <= clientHeight - gap
      ? below : anchor.top - gap - menu.offsetHeight) + 'px';
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  return <>
    <button ref={trigger} type="button" className="plain row-actions-trigger" popoverTarget={id}
      aria-label={label ?? 'More actions'} title="More actions"><EllipsisVertical aria-hidden="true" /></button>
    <div id={id} ref={popover} popover="auto" className="row-actions-popover" role="group"
      aria-label={label ?? 'Row actions'} onToggle={position}>
      {items.filter(Boolean).map(({ label: text, icon: Icon, onSelect, disabled }) =>
        <button key={text} type="button" disabled={disabled} onClick={() => {
          popover.current.hidePopover();
          trigger.current.focus({ preventScroll: true });
          onSelect();
        }}>{Icon && <Icon aria-hidden="true" />}{text}</button>)}
    </div>
  </>;
}
