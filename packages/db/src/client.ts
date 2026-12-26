import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/client/client'

/**
 * Creates a Prisma client. The connection string defaults to DATABASE_URL from
 * the environment of the app that imports this package, so each app can
 * connect with its own database role.
 *
 * Apps import this from `@vogat/db`, which is server-only. The seed and the
 * scripts run outside Next.js, so they import this file directly.
 */
export function createPrismaClient(
    connectionString: string | undefined = process.env.DATABASE_URL,
): PrismaClient {
    const adapter = new PrismaPg({ connectionString })
    return new PrismaClient({ adapter })
}
