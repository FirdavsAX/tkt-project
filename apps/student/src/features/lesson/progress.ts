/**
 * Where the student stopped, remembered on this device only. The progress API (work plan, 24) will
 * choose the next step and keep the video position instead, and it connects here.
 * This is never a result: whether a lesson is completed or mastered comes only from the server.
 */
type LastLesson = { lessonId: string; moduleId: string }

const lastLessonKey = (userId: string) => `last-lesson-${userId}`
// By video, so a replaced video starts from its beginning.
const positionKey = (userId: string, videoKey: string) => `video-${userId}-${videoKey}`

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Without storage the app works, it only forgets the place.
  }
}

export function readLastLesson(userId: string): LastLesson | null {
  const [moduleId, lessonId] = read(lastLessonKey(userId))?.split(' ') ?? []
  return moduleId && lessonId ? { moduleId, lessonId } : null
}

export const saveLastLesson = (userId: string, { moduleId, lessonId }: LastLesson) =>
  write(lastLessonKey(userId), `${moduleId} ${lessonId}`)

/** Whole seconds. */
export const readVideoPosition = (userId: string, videoKey: string) =>
  Number(read(positionKey(userId, videoKey))) || 0

/** Null after the video was watched to its end. */
export const saveVideoPosition = (userId: string, videoKey: string, seconds: number | null) =>
  write(positionKey(userId, videoKey), seconds === null ? null : String(Math.floor(seconds)))
