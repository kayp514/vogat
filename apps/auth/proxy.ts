import { ternSecureProxy, createRouteMatcher } from '@tern-secure/nextjs/server';
import { authCookies } from '@/lib/auth';

const publicPaths = createRouteMatcher([
    "/sign-in",
    // Also the code screen, /sign-up/verify-email-code.
    "/sign-up(.*)",
    "/unauthorized",
    "/api/auth/(.*)",
    "/__/auth/(.*)",
    "/__/firebase/(.*)",
]);

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
};

export default ternSecureProxy(async (auth, request) => {
    if (!publicPaths(request)) {
        await auth.protect();
    }
}, {
    session: { maxAge: '90 minutes' },
    cookies: authCookies,
});