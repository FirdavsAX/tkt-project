import type { Section } from '@exam-prep/app-core'
import type { IconName } from '@exam-prep/ui/components'
import { Preferences } from './Preferences'

export const sections: readonly (Section & { icon: IconName })[] = [
  { path: '/', label: 'home', icon: 'home' },
  { path: '/learn', label: 'learn', icon: 'learn' },
  { path: '/practice', label: 'practice', icon: 'practice' },
  { path: '/profile', label: 'profile', icon: 'profile', fallback: <Preferences /> },
]
