import { useEffect, useRef } from 'preact/hooks';
import Tooltip from 'bootstrap/js/dist/tooltip.js';

/** Bootstrap tooltip on a ref; `title` can change (e.g. language switch). */
export function useTooltip(elementRef, title, placement = 'bottom') {
  const tipRef = useRef(null);
  const titleRef = useRef(title);
  titleRef.current = title;

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return undefined;
    // Bootstrap skips show() unless title is non-empty. A function keeps the
    // current label without recreating the tooltip when the text changes.
    const hover = matchMedia('(hover: hover)').matches;
    const tip = new Tooltip(el, {
      container: 'body',
      placement,
      trigger: hover ? 'hover' : 'manual',
      title: () => titleRef.current,
    });
    tipRef.current = tip;
    let suppress = false;
    const hide = () => {
      suppress = true;
      tip.hide();
    };
    const allow = () => {
      suppress = false;
    };
    const onShow = (e) => {
      if (suppress) e.preventDefault();
    };
    el.addEventListener('click', hide);
    el.addEventListener('mouseleave', allow);
    el.addEventListener('show.bs.tooltip', onShow);
    addEventListener('hashchange', hide);
    return () => {
      el.removeEventListener('click', hide);
      el.removeEventListener('mouseleave', allow);
      el.removeEventListener('show.bs.tooltip', onShow);
      removeEventListener('hashchange', hide);
      tip.dispose();
      tipRef.current = null;
    };
  }, [elementRef, placement]);

  useEffect(() => {
    tipRef.current?.setContent({ '.tooltip-inner': title });
  }, [title]);
}
