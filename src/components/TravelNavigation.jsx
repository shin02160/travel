import { Icon } from '../icons.jsx';
import { useEffect, useRef } from 'react';
import { JOURNEY_GROUPS, journeyGroup, groupDestination, journeyTabHref } from '../journeyNavigation.js';

export default function TravelNavigation({ tabs, icons, selected, onSelect, groupHistory = {} }) {
  const current = journeyGroup(selected) ?? JOURNEY_GROUPS[0];
  const subnav = useRef(null), chooser = useRef(null), dock = useRef(null);
  const focusSelection = useRef(false);
  const insidePointer = useRef(false);
  useEffect(() => {
    const closeOutside = event => {
      const menu = chooser.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    const pointerDown = event => {
      const menu = chooser.current;
      insidePointer.current = Boolean(menu?.open && event.target instanceof Node && menu.contains(event.target));
      closeOutside(event);
    };
    const focusIn = event => {
      // Some mobile browsers move focus to the content/body between a menu
      // pointerdown and click. Closing here removes the pending click target.
      if (!insidePointer.current) closeOutside(event);
    };
    const finishPointer = () => { insidePointer.current = false; };
    document.addEventListener('pointerdown', pointerDown);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('click', finishPointer);
    document.addEventListener('pointercancel', finishPointer);
    document.addEventListener('keydown', finishPointer);
    return () => {
      document.removeEventListener('pointerdown', pointerDown);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('click', finishPointer);
      document.removeEventListener('pointercancel', finishPointer);
      document.removeEventListener('keydown', finishPointer);
    };
  }, []);
  useEffect(() => {
    const element = dock.current;
    const shell = element?.closest('.journey-shell');
    if (!shell) return;
    const measure = () => shell.style.setProperty('--journey-dock-height', `${element.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => { observer.disconnect(); shell.style.removeProperty('--journey-dock-height'); };
  }, []);
  useEffect(() => {
    const nav = subnav.current;
    // Keep chooser state in sync with native hash/back navigation too.
    if (chooser.current) chooser.current.open = false;
    insidePointer.current = false;
    const reveal = () => {
      const button = nav?.querySelector('[aria-current="page"]');
      if (button) nav.scrollTo({ left: button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2, behavior: 'auto' });
    };
    reveal();
    if (focusSelection.current) {
      nav?.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
      focusSelection.current = false;
    }
    const observer = new ResizeObserver(reveal);
    if (nav) observer.observe(nav);
    return () => observer.disconnect();
  }, [selected]);
  const select = tab => {
    insidePointer.current = false;
    if (chooser.current?.open) {
      chooser.current.open = false;
      if (tab === selected) subnav.current?.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
      else focusSelection.current = true;
    }
    onSelect(tab);
  };
  return <div className="travel-navigation journey-navigation">
    <nav className="journey-group-list" ref={dock} aria-label="여행 메뉴 그룹">
      {JOURNEY_GROUPS.map(group => <button type="button" key={group.id} aria-pressed={current.id === group.id}
        onClick={() => select(groupDestination(group, selected, groupHistory))}>
        <span className="travel-icon" aria-hidden="true"><Icon name={group.icon} size={21} /></span><span>{group.label}</span>
      </button>)}
    </nav>
    <div className="journey-subnav-row"><nav className="journey-subnav" ref={subnav} aria-label={`${current.label} 상세 메뉴`}>
      {current.tabs.filter(tab => Object.hasOwn(tabs, tab)).map(tab => <button key={tab} type="button" aria-current={selected === tab ? 'page' : undefined} aria-pressed={selected === tab} onClick={() => select(tab)}>
        <span className="travel-icon" aria-hidden="true"><Icon name={icons[tab]} size={18} /></span>{tabs[tab]}
      </button>)}
    </nav><details className="journey-menu-chooser" ref={chooser} onKeyDown={event => {
      if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary').focus(); }
    }}><summary>전체 메뉴</summary><nav className="journey-menu-options" aria-label="전체 여행 메뉴">
      {JOURNEY_GROUPS.map(group => <section key={group.id}><h3>{group.label}</h3><div>{group.tabs.filter(tab => Object.hasOwn(tabs, tab)).map(tab => <a
        key={tab} href={journeyTabHref(window.location.hash, tab)} aria-current={selected === tab ? 'page' : undefined} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); select(tab);
        }}>{tabs[tab]}</a>)}</div></section>)}
    </nav></details></div>
  </div>;
}
