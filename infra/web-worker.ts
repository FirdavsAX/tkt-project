interface Env {
  API: Fetcher
}

/**
 * Serves `/v1` from the app's own address. The session cookie is `SameSite=Strict`, so the API must
 * not live on another site. Cloudflare serves every other path from the built files.
 */
export default {
  fetch: (request, env) => env.API.fetch(request),
} satisfies ExportedHandler<Env>
