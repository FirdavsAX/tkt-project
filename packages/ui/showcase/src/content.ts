/** Sample teaching content, in the language a methodist would write it. */
export const contentLang = 'en'

export const multipleChoice = {
  prompt:
    'A teacher repeats a learner’s sentence with the mistake corrected and carries on talking. What is the teacher doing?',
  options: [
    { id: 'recast', text: 'Recasting' },
    { id: 'elicit', text: 'Eliciting' },
    { id: 'drill', text: 'Drilling the correct sentence with the whole class' },
  ],
  review: {
    correctOptionId: 'recast',
    explanation:
      'Recasting gives the correct form without stopping the conversation. Eliciting would ask the learner to find it.',
  },
}

export const matching = {
  instructions: 'Match the classroom activities with the teaching aims.\nThere is one extra aim.',
  options: [
    { id: 'gist', text: 'to practise reading for gist' },
    { id: 'detail', text: 'to practise listening for detail' },
    { id: 'fluency', text: 'to develop oral fluency' },
    { id: 'accuracy', text: 'to improve grammatical accuracy' },
    { id: 'interest', text: 'to raise interest in the topic' },
    { id: 'spelling', text: 'to check spelling' },
  ],
  questions: [
    {
      id: 'headlines',
      prompt: 'Learners read an article quickly and choose the best headline for it.',
      review: { correctOptionId: 'gist' },
    },
    {
      id: 'timetable',
      prompt: 'Learners listen to an announcement and write down the train times.',
      review: { correctOptionId: 'detail' },
    },
    {
      id: 'discussion',
      prompt: 'Learners discuss in small groups which three objects to take to an island.',
      review: {
        correctOptionId: 'fluency',
        explanation: 'The aim is to keep talking. The teacher notes mistakes for later.',
      },
    },
  ],
}

export const lessonMarkdown = `# Presenting new language

A presentation shows learners **what a form means**, how it is *used* and how it sounds.

## Ways to show meaning

1. Use a picture, a gesture or a real object.
2. Give a short situation and ask concept questions.
3. Compare the new word with one learners know.

> **Concept question:** a short question that checks meaning without using the new form.

| Technique | Works well for |
| --- | --- |
| Realia | concrete nouns |
| Timeline | tenses |

Read more about [concept checking](https://www.teachingenglish.org.uk/).
`

export const topics = [
  { id: 'phonology', name: 'Phonology', count: 24, updated: '2026-11-02' },
  { id: 'lexis', name: 'Lexis', count: 31, updated: '2026-12-14' },
  { id: 'grammar', name: 'Grammar', count: 18, updated: '2026-10-21' },
]
