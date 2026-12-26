import 'server-only'
import type { PrismaClient } from '../generated/client/client'
import { createPrismaClient } from './client'

export type { Prisma } from '../generated/client/client'
export { createPrismaClient }

const globalForPrisma = global as unknown as {
    prisma: PrismaClient
}

const prisma = globalForPrisma.prisma || createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

export default prisma
