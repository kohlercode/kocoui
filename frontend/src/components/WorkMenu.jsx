import { useEffect, useRef } from 'preact/hooks';

/** Custom menu. Position is set from JS so the markup has no style attribute. */
export function WorkMenu({ x, y, items, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.left = '0px';
    el.style.top = '0px';
    const rect = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.querySelector('button:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    function onKey(e) {
      const el = ref.current;
      if (!el) return;
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const buttons = [...el.querySelectorAll('button:not(:disabled)')];
      if (!buttons.length) return;
      const index = buttons.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown'
        ? (index + 1) % buttons.length
        : (index - 1 + buttons.length) % buttons.length;
      buttons[next].focus();
    }
    function onPointer(e) {
      if (!ref.current?.contains(e.target)) onClose();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [onClose]);

  return (
    <div ref={ref} class="dropdown-menu show work-menu" role="menu">
      {items.map((item) => (
        item.sep
          ? <hr key={item.id} class="dropdown-divider" />
          : (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              class={`dropdown-item ${item.danger ? 'text-danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                onClose();
                item.run();
              }}
            >
              {item.label}
            </button>
          )
      ))}
    </div>
  );
}
