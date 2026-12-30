import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpRight,
  Bookmark,
  Check,
  CircleMinus,
  CodeXml,
  ExternalLink,
  FoldVertical,
  Globe,
  Layers,
  LayoutGrid,
  Link2,
  List,
  ListTree,
  MessageSquare,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Rss,
  Sparkles,
  Star,
  Target,
  Undo2,
  Upload,
} from 'lucide-react'
import type { ReactNode } from 'react'

export type CellIconName =
  | 'bookmark'
  | 'bookmark-filled'
  | 'discussion'
  | 'external'
  | 'link'
  | 'agent'
  | 'check'
  | 'refresh'
  | 'edit'
  | 'unsubscribe'
  | 'layout-index'
  | 'layout-columns'
  | 'layout-stories'
  | 'firehose-fold'
  | 'firehose-lane'
  | 'source-web'
  | 'source-feed'
  | 'order-newest'
  | 'order-oldest'
  | 'order-feed'
  | 'order-best'
  | 'scope-feed'
  | 'scope-library'
  | 'scope-feeds'
  | 'scope-everywhere'
  | 'arrow-up-right'
  | 'plus'
  | 'upload'
  | 'retry'
  | 'code'
  | 'return-today'
  | 'text-small'
  | 'text-medium'
  | 'text-large'

const STROKE = 1.75

export function CellIcon({
  name,
  size = 16,
  spin = false,
}: {
  readonly name: CellIconName
  readonly size?: number
  readonly spin?: boolean
}): ReactNode {
  if (name === 'text-small' || name === 'text-medium' || name === 'text-large') {
    return (
      <span className="x-cell-aa" data-size={name.slice(5)} aria-hidden="true">
        Aa
      </span>
    )
  }

  const props = {
    className: spin ? 'x-cell-ico x-cell-spin' : 'x-cell-ico',
    size,
    strokeWidth: STROKE,
    'aria-hidden': true as const,
  }

  switch (name) {
    case 'bookmark':
      return <Bookmark {...props} />
    case 'bookmark-filled':
      return <Bookmark {...props} fill="currentColor" />
    case 'discussion':
      return <MessageSquare {...props} />
    case 'external':
      return <ExternalLink {...props} />
    case 'link':
      return <Link2 {...props} />
    case 'agent':
      return <Sparkles {...props} />
    case 'check':
      return <Check {...props} />
    case 'refresh':
      return <RefreshCw {...props} />
    case 'edit':
      return <Pencil {...props} />
    case 'unsubscribe':
      return <CircleMinus {...props} />
    case 'layout-index':
      return <List {...props} />
    case 'layout-columns':
      return <LayoutGrid {...props} />
    case 'layout-stories':
      return <ListTree {...props} />
    case 'firehose-fold':
      return <FoldVertical {...props} />
    case 'firehose-lane':
      return <PanelRight {...props} />
    case 'source-web':
    case 'scope-everywhere':
      return <Globe {...props} />
    case 'source-feed':
    case 'scope-feeds':
      return <Rss {...props} />
    case 'order-newest':
      return <ArrowDownWideNarrow {...props} />
    case 'order-oldest':
      return <ArrowUpNarrowWide {...props} />
    case 'order-feed':
      return <Layers {...props} />
    case 'order-best':
      return <Star {...props} />
    case 'scope-feed':
      return <Target {...props} />
    case 'scope-library':
      return <Bookmark {...props} />
    case 'arrow-up-right':
      return <ArrowUpRight {...props} />
    case 'plus':
      return <Plus {...props} />
    case 'upload':
      return <Upload {...props} />
    case 'retry':
      return <RotateCw {...props} />
    case 'code':
      return <CodeXml {...props} />
    case 'return-today':
      return <Undo2 {...props} />
  }
}

export function MorphCellIcon({
  done,
  idle,
  finished,
  size = 19,
}: {
  readonly done: boolean
  readonly idle: CellIconName
  readonly finished: CellIconName
  readonly size?: number
}) {
  return (
    <span className="x-cell-morph" data-done={done ? '' : undefined}>
      <span className="x-cell-morph-a">
        <CellIcon name={idle} size={size} />
      </span>
      <span className="x-cell-morph-b">
        <CellIcon name={finished} size={size} />
      </span>
    </span>
  )
}
