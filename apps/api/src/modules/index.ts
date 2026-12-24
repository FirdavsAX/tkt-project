import type { ApiModule } from '../module'
import { assessmentModule } from './assessment'
import { catalogModule } from './catalog'
import { commerceModule } from './commerce'
import { identityModule } from './identity'
import { learningModule } from './learning'
import { operationsModule } from './operations'
import { questionBankModule } from './question-bank'

export const modules: ApiModule[] = [
  identityModule,
  catalogModule,
  questionBankModule,
  assessmentModule,
  learningModule,
  commerceModule,
  operationsModule,
]
