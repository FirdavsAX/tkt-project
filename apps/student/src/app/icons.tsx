import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CircleCheck,
  ClipboardList,
  Download,
  FileCheck2,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  ListX,
  LockKeyhole,
  Target,
  UserRound,
  X,
} from 'lucide-react'

/** Every icon of the student app, by what it means here. */
const icons = {
  achievements: Award,
  back: ArrowLeft,
  brand: GraduationCap,
  cards: Layers,
  check: Check,
  close: X,
  download: Download,
  forward: ArrowRight,
  history: History,
  home: LayoutDashboard,
  learn: BookOpen,
  lock: LockKeyhole,
  mistakes: ListX,
  mock: FileCheck2,
  practice: ClipboardList,
  profile: UserRound,
  success: CircleCheck,
  target: Target,
}

export type IconName = keyof typeof icons

/** Always decorative. The text next to it carries the meaning. */
export function Icon({ name }: { name: IconName }) {
  const Drawing = icons[name]
  return <Drawing className="ui-icon" aria-hidden="true" />
}

/** The icon at the start of a list row. */
export function RowIcon({ name }: { name: IconName }) {
  return (
    <span className="row-icon">
      <Icon name={name} />
    </span>
  )
}
