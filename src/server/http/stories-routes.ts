import { Hono } from 'hono'
import type { Stories } from '../../shared/api.js'
import type { StoriesService } from '../stories/stories-service.js'

export interface StoriesRouteDependencies {
  readonly stories: Pick<StoriesService, 'open'>
}

export function storiesRoutes(deps: StoriesRouteDependencies): Hono {
  const app = new Hono()

  app.get('/stories', (c) => c.json<Stories>(deps.stories.open()))

  return app
}
