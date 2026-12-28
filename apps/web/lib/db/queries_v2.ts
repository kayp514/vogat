import prisma from '@vogat/db';
import type { DomainUser } from '@/lib/db/types';

// TODO(VGT-30): inviting a member replaces the old auth-table and
// invitation queries. The server creates the Firebase user in the admin's tenant and
// inserts a pbx_users row with status "invited".
// TODO(VGT-31): a pending guest is a pbx_users row with status "invited" and
// no firebaseUid, bound on the guest's first sign-in.

// ============================================================================
// DOMAIN USER QUERIES
// ============================================================================

// TODO(VGT-32): merge Firebase profile data (name, photo) into the list.
export async function listUsersByDomainId(domainId: string): Promise<DomainUser[]> {
    return prisma.pbx_users.findMany({
        where: {
            domainId
        },
        select: {
            id: true,
            user_uuid: true,
            username: true,
            email: true,
            status: true,
            userType: true,
            firebaseUid: true,
            groupId: true,
            created: true,
        },
        orderBy: {
            created: 'desc'
        }
    });
}

/**
 * Web label (`pbx_domains.portalName`) of the organization a user belongs to,
 * by Firebase uid. Used by onboarding to send an existing member to their own
 * host. Not used for routing: the proxy resolves the organization from the host.
 */
export async function getPortalNameByUserId(uid: string): Promise<string | null> {
    const pbxUser = await prisma.pbx_users.findFirst({
        where: { firebaseUid: uid },
        select: { pbx_domains: { select: { portalName: true } } },
    });

    return pbxUser?.pbx_domains?.portalName ?? null;
}

/**
 * Organizations a user belongs to, by Firebase uid: one `pbx_users` row per
 * organization. Used by the org switcher (VGT-75). Disabled organizations are
 * left out because the proxy does not serve their host, and so are those where
 * the user is not active because the proxy refuses them (VGT-55).
 */
export async function listOrgsForUser(
    uid: string,
): Promise<{ id: string; portalName: string }[]> {
    const rows = await prisma.pbx_users.findMany({
        where: { firebaseUid: uid, status: 'active', pbx_domains: { disabled: false } },
        select: { pbx_domains: { select: { id: true, portalName: true } } },
        orderBy: { pbx_domains: { portalName: 'asc' } },
    });

    return rows.map((row) => row.pbx_domains);
}
