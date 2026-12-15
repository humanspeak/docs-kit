import type { Handle } from '@sveltejs/kit/hooks'

export const createSecurityHeadersHandle = (): Handle => {
    return async ({ event, resolve }) => {
        const response = await resolve(event)
        const headers = new Headers(response.headers)
        headers.set('X-Content-Type-Options', 'nosniff')
        headers.set('X-Frame-Options', 'DENY')
        headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
        headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
        headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')
        headers.set('Cross-Origin-Opener-Policy', 'same-origin')
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers
        })
    }
}
