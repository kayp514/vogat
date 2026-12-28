import { NextResponse, type NextRequest } from 'next/server';
import { notFound } from 'next/navigation';
import { ternSecureProxy, createRouteMatcher } from '@tern-secure/nextjs/server';
import { authCookies } from '@/lib/auth';
import { AUTH_ORIGIN } from '@/lib/hosts';
import { hasOrgAccessCached } from '@/lib/access';
import { ORG_HEADER, encodeOrg } from '@/lib/org-header';
import { getOrgByHost } from '@/lib/org-host';

const publicPaths = createRouteMatcher([
    "/api/auth/(.*)",
    "/__/auth/(.*)",
    "/__/firebase/(.*)",
]);

// Checks the session itself, so that a signed-out client gets a 401.
// `auth.protect` would redirect it to the sign-in page.
// It also checks the membership itself, without the cache.
const answersSignedOut = createRouteMatcher(["/api/ternsecure-realtime/token"]);

// Needs a session but no membership: the user accepts an invite to become a
// member (the page is not built yet).
const skipAccessCheck = createRouteMatcher(["/accept-invite"]);

const apiPaths = createRouteMatcher(["/api/(.*)", "/trpc/(.*)"]);

// Sign-in and sign-up live on the auth app (VGT-21); these paths only redirect there.
const authPages = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

// Skips only the host → organization lookup, not auth.protect. Machines
// (FreeSWITCH, Cloud Run) call these on an IP or internal host, which is not
// <label>.<root domain>. The FreeSWITCH routes find the organization by the SIP
// domain (pbx_domains.name) themselves.
const skipOrgResolution = createRouteMatcher([
    "/api/v1/xmlhandler(.*)",
    "/api/v1/httpapihandler(.*)",
    "/api/v1/domains/(.*)",
]);

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
};

export default ternSecureProxy(async (auth, request) => {
    // Never pass on an organization header sent by the client.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete(ORG_HEADER);

    // Resolve the organization from the host (VGT-14): `<portalName>.<ROOT_DOMAIN>`.
    // The bare root domain and the auth host are never an organization.
    let orgId: string | null = null;
    if (!skipOrgResolution(request)) {
        const { host, org } = await getOrgByHost(request);
        const orgNotFound = host.kind === 'unknown' || (host.kind === 'org' && (!org || org.disabled));
        if (orgNotFound && isServerAction(request)) {
            return refuseServerAction(request, 404, 'Organization not found.');
        }
        if (host.kind === 'unknown') {
            notFound();
        }
        if (host.kind === 'org') {
            if (!org || org.disabled) {
                notFound();
            }
            requestHeaders.set(ORG_HEADER, encodeOrg(org));
            orgId = org.id;
        }
        if (authPages(request)) {
            const isSignUp = request.nextUrl.pathname.startsWith('/sign-up');
            return NextResponse.redirect(
                isSignUp ? authSignUpUrl() : orgSignInUrl(org?.firebaseTenantId ?? null),
            );
        }
        // The bare root domain has no organization pages: `/` goes to onboarding
        // (VGT-19). The organization pages there show the not-found page.
        if (host.kind === 'root' && request.nextUrl.pathname === '/') {
            const url = request.nextUrl.clone();
            url.pathname = '/onboarding';
            return NextResponse.redirect(url);
        }
    }

    if (!publicPaths(request) && !answersSignedOut(request)) {
        if (isServerAction(request) && !(await auth()).userId) {
            return refuseServerAction(request, 401, 'Your session has ended. Sign in again.');
        }
        const { userId } = await auth.protect();
        // The session cookie is shared by every organization host, so a session
        // alone is not enough: the user must be an active member or guest of
        // this organization (VGT-55).
        if (orgId && !skipAccessCheck(request) && !(await hasOrgAccessCached(orgId, userId))) {
            return noAccess(request, requestHeaders);
        }
    }

    return NextResponse.next({ request: { headers: requestHeaders } });
}, async (request) => {
    // Per-request options (TAS-9, VGT-70, VGT-56). On an organization host:
    // - `tenantId`: the SDK forwards it on its own internal header (always
    //   overwritten, so a value sent by the browser is dropped).
    // - `signInUrl` with `org_id`: sign-in happens on the auth app, which has no
    //   database. Its provider reads `org_id` (`tenantIdParam`) and signs in
    //   against that tenant. The SDK appends `redirect_url`. `org_id` is only a
    //   hint: Firebase checks that the user exists in that tenant.
    // The SDK does not check the token tenant on the server yet (TAS-16).
    const options = {
        session: { maxAge: '90 minutes' },
        cookies: authCookies,
    } as const;
    if (skipOrgResolution(request)) {
        return options;
    }
    const { org } = await getOrgByHost(request);
    if (!org || org.disabled) {
        // Leave the keys out, not `undefined`: the SDK spreads these options
        // over its defaults, so `signInUrl: undefined` would erase
        // NEXT_PUBLIC_SIGN_IN_URL.
        return options;
    }
    return {
        ...options,
        tenantId: org.firebaseTenantId,
        signInUrl: orgSignInUrl(org.firebaseTenantId),
    };
});

/** True for a server action called from the browser's JavaScript. */
function isServerAction(request: NextRequest): boolean {
    return request.method === 'POST' && request.headers.has('next-action');
}

/**
 * Refuses a server action and makes the browser load the current page again
 * (VGT-169). That request goes through this proxy as a page: it renews the
 * session if that is still possible, and otherwise redirects to sign-in or shows
 * the not-found page.
 *
 * `notFound()` and `auth.protect()` must not answer a server action: they rewrite
 * to a page that does not exist, and Next.js then forwards the action to its own
 * page, through this proxy again. On Next.js 16.1.1 that never ended.
 *
 * `x-action-redirect` is the header Next.js uses for `redirect()` in an action.
 * It is not documented. Without it, the action fails with `message`.
 */
function refuseServerAction(request: NextRequest, status: number, message: string): NextResponse {
    const { pathname, search } = request.nextUrl;
    // Next.js reads the redirect type after the first `;`.
    const currentPage = `${pathname}${search}`.replaceAll(';', '%3B');
    return new NextResponse(message, {
        status,
        headers: {
            'content-type': 'text/plain',
            'cache-control': 'no-store',
            'x-action-redirect': `${currentPage};replace`,
        },
    });
}

/**
 * Answers a signed-in user who has no access to the organization. A page request
 * shows the no-access page at the same address, so there is no redirect that
 * could loop. Anything else is refused here: a server action posted to a page
 * would still run if the request were rewritten.
 */
function noAccess(request: NextRequest, requestHeaders: Headers): NextResponse {
    const isPage = (request.method === 'GET' || request.method === 'HEAD') && !apiPaths(request);
    if (!isPage) {
        return NextResponse.json(
            { error: 'You do not have access to this organization' },
            { status: 403 },
        );
    }
    const url = request.nextUrl.clone();
    url.pathname = '/no-access';
    url.search = '';
    return NextResponse.rewrite(url, { status: 403, request: { headers: requestHeaders } });
}

/** The auth app's sign-in URL with the organization's tenant as `org_id` (VGT-56). */
function orgSignInUrl(firebaseTenantId: string | null): string {
    const url = new URL(process.env.NEXT_PUBLIC_SIGN_IN_URL || '/sign-in', AUTH_ORIGIN);
    if (firebaseTenantId) {
        url.searchParams.set('org_id', firebaseTenantId);
    }
    return url.toString();
}

/** The auth app's sign-up URL. A relative env value resolves against the auth app. */
function authSignUpUrl(): string {
    return new URL(process.env.NEXT_PUBLIC_SIGN_UP_URL || '/sign-up', AUTH_ORIGIN).toString();
}
