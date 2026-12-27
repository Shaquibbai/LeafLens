
import app from './app'
import { env } from './config/env'

app.listen(env.PORT, () => {
  console.log(`LeafLens API running on http://localhost:${env.PORT}`)
})
