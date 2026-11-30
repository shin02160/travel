import { Icon } from '../icons.jsx';
import { JOURNEY_GROUPS, journeyGroup, groupDestination } from '../journeyNavigation.js';

export default function TravelNavigation({ tabs, icons, selected, onSelect, groupHistory = {} }) {
  const current = journeyGroup(selected) ?? JOURNEY_GROUPS[0];
  return <div className="travel-navigation journey-navigation">
    <nav className="journey-group-list" aria-label="여행 메뉴 그룹">
      {JOURNEY_GROUPS.map(group => <button type="button" key={group.id} aria-pressed={current.id === group.id}
        onClick={() => onSelect(groupDestination(group, selected, groupHistory))}>
        <span className="travel-icon" aria-hidden="true"><Icon name={group.icon} size={21} /></span><span>{group.label}</span>
      </button>)}
    </nav>
    <nav className="journey-subnav" aria-label={`${current.label} 상세 메뉴`}>
      {current.tabs.filter(tab => Object.hasOwn(tabs, tab)).map(tab => <button key={tab} type="button" aria-pressed={selected === tab} onClick={() => onSelect(tab)}>
        <span className="travel-icon" aria-hidden="true"><Icon name={icons[tab]} size={18} /></span>{tabs[tab]}
      </button>)}
    </nav>
  </div>;
}
