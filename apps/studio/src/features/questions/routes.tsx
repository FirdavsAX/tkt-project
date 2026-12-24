import type { RouteObject } from 'react-router'
import { NewQuestionPage, QuestionPage } from './QuestionPage'
import { QuestionsPage } from './QuestionsPage'
import './questions.css'

export const routes: RouteObject[] = [
  { path: '/questions', element: <QuestionsPage /> },
  { path: '/questions/new', element: <NewQuestionPage /> },
  { path: '/questions/:id', element: <QuestionPage /> },
]
