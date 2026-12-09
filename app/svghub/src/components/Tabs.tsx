import type { TabType } from '../models/AppModel'

interface TabItem {
  key: TabType
  label: string
  count: number
}

interface Props {
  activeTab: TabType
  tabs: TabItem[]
  onChange: (tab: TabType) => void
}

export default function Tabs({ activeTab, tabs, onChange }: Props) {
  return (
    <div className="no-scrollbar mb-5 flex w-fit max-w-full gap-6 overflow-x-auto overflow-y-hidden border-b border-line sm:mb-7 sm:gap-8">
      {tabs.map(tab => (
        <button
          key={tab.key}
          onClick={() => onChange(tab.key)}
          className={`relative flex shrink-0 items-center gap-2 whitespace-nowrap py-3 text-sm transition-colors ${
            activeTab === tab.key
              ? 'font-medium text-ink'
              : 'text-ink-muted hover:text-ink-secondary'
          }`}
        >
          <span>{tab.label}</span>
          <span
            className={`text-xs tabular-nums transition-colors ${
              activeTab === tab.key ? 'text-accent' : 'text-ink-muted'
            }`}
          >
            {tab.count.toLocaleString('en-US')}
          </span>
          {activeTab === tab.key && (
            <span className="absolute bottom-0 inset-x-0 h-0.5 bg-accent" />
          )}
        </button>
      ))}
    </div>
  )
}
