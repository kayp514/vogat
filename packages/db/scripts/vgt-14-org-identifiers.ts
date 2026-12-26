// VGT-14 one-off data script (not a Prisma migration).
//
// Brings the existing pbx_domains rows in line with the identifier decision:
//   portalName = web label (`acme`), the proxy routes on it
//   name       = SIP domain, `<label>.<SIP_DOMAIN_SUFFIX>` (default app.ternsecure.com)
// and rewrites the old SIP domain in the text columns listed in section 6 of the
// spike, if any rows hold it.
// Spike: https://lifesprintcare.atlassian.net/wiki/spaces/ICII/pages/18972712
//
// Run it BEFORE the migration 20261205222621_vgt_14_portal_name_required, which
// makes portalName NOT NULL.
//
//   pnpm --filter @vogat/db exec tsx scripts/vgt-14-org-identifiers.ts           # dry run
//   pnpm --filter @vogat/db exec tsx scripts/vgt-14-org-identifiers.ts --apply   # write
//
// Not touched, on purpose:
//   - pbx_xml_cdr and pbx_call_timeline: call history, left as it was (only counted).
//   - pbx_sip_profile_settings `context`: switch-wide, not per organization (VGT-63).

import 'dotenv/config'
import { createPrismaClient } from '../src/client'
import { sipDomainFor, sipDomainSuffix } from '../src/sip-domain'

const apply = process.argv.includes('--apply')
const prisma = createPrismaClient()

/** Known rows from the development database, by their current name. */
const KNOWN_ROWS: Record<string, string> = {
    // Created by the old signup: portalName is already `lifesprintcare`.
    'lifesprintcare.internal.vgtpbx.com': 'lifesprintcare',
    // Created by the old seed, with no portalName.
    'pbx.lifesprintcare.ca': 'pbx',
}
const OLD_SIGNUP_SUFFIX = '.internal.vgtpbx.com'

type DomainRow = { id: string; name: string; portalName: string | null; disabled: boolean }

// Raw SQL: the generated client already types portalName as required, but rows
// without one exist until this script has run.
async function readDomains(): Promise<DomainRow[]> {
    return prisma.$queryRawUnsafe<DomainRow[]>(
        'SELECT id::text AS id, name, "portalName", disabled FROM pbx_domains ORDER BY name',
    )
}

type Change = { id: string; oldName: string; newName: string; oldPortal: string | null; newPortal: string }

/** Columns that hold exactly the SIP domain. */
const EXACT_COLUMNS: Array<[table: string, column: string]> = [
    ['pbx_dialplans', 'context'],
    ['pbx_dialplan_excludes', 'domain_name'],
    ['pbx_extensions', 'user_context'],
    ['pbx_extensions', 'dial_domain'],
    ['pbx_ivr_menus', 'context'],
    ['pbx_ring_groups', 'context'],
    ['pbx_call_flows', 'context'],
    ['pbx_gateways', 'context'],
    ['pbx_gateways', 'from_domain'],
    ['pbx_gateways', 'realm'],
    ['pbx_access_control_nodes', 'domain'],
]

/** Columns that can embed the SIP domain, for example `101@<name>`. */
const EMBEDDED_COLUMNS: Array<[table: string, column: string]> = [
    ['pbx_dialplan_details', 'data'],
    ['pbx_extensions', 'mwi_account'],
    ['pbx_extensions', 'dial_string'],
]

/** History: counted, never rewritten. */
const HISTORY_COLUMNS: Array<[table: string, column: string]> = [
    ['pbx_xml_cdr', 'domain_name'],
    ['pbx_xml_cdr', 'context'],
    ['pbx_call_timeline', 'context'],
    ['pbx_call_timeline', 'other_leg_context'],
    ['pbx_call_timeline', 'cf_domain'],
]

/** Regex matching the domain as a whole name, not as part of a longer host. */
function domainPattern(domain: string): string {
    const escaped = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return `(?<![a-z0-9.-])${escaped}(?![a-z0-9-])`
}

async function printDomains(title: string) {
    console.log(`\n${title}`)
    console.table(await readDomains())
}

async function planChanges(): Promise<Change[]> {
    const rows = await readDomains()
    const changes: Change[] = []
    for (const row of rows) {
        let label = KNOWN_ROWS[row.name]
        if (!label && row.name.endsWith(OLD_SIGNUP_SUFFIX)) {
            label = row.name.slice(0, -OLD_SIGNUP_SUFFIX.length)
        }
        if (!label) {
            if (!row.portalName) {
                throw new Error(`Row ${row.id} (${row.name}) has no portalName and no known label. Add it to KNOWN_ROWS.`)
            }
            continue
        }
        if (row.portalName && row.portalName !== label) {
            throw new Error(`Row ${row.id} (${row.name}) has portalName "${row.portalName}", expected "${label}". Stopping.`)
        }
        const newName = sipDomainFor(label)
        if (newName === row.name && row.portalName === label) continue
        changes.push({ id: row.id, oldName: row.name, newName, oldPortal: row.portalName, newPortal: label })
    }
    return changes
}

async function countMatches(table: string, column: string, domain: string, embedded: boolean): Promise<number> {
    const sql = embedded
        ? `SELECT count(*)::int AS n FROM "${table}" WHERE "${column}" ~ $1`
        : `SELECT count(*)::int AS n FROM "${table}" WHERE "${column}" = $1`
    const result = await prisma.$queryRawUnsafe<Array<{ n: number }>>(sql, embedded ? domainPattern(domain) : domain)
    return result[0]?.n ?? 0
}

async function main() {
    console.log(`Mode: ${apply ? 'APPLY' : 'dry run (pass --apply to write)'}`)
    console.log(`SIP domain suffix: ${sipDomainSuffix()}`)

    await printDomains('pbx_domains before')

    const changes = await planChanges()
    console.log('\nPlanned pbx_domains changes')
    console.table(changes)

    // Count text columns holding an old name.
    const textWork: Array<{ table: string; column: string; kind: string; oldName: string; rows: number }> = []
    for (const change of changes) {
        if (change.oldName === change.newName) continue
        for (const [table, column] of EXACT_COLUMNS) {
            textWork.push({ table, column, kind: 'exact', oldName: change.oldName, rows: await countMatches(table, column, change.oldName, false) })
        }
        for (const [table, column] of EMBEDDED_COLUMNS) {
            textWork.push({ table, column, kind: 'embedded', oldName: change.oldName, rows: await countMatches(table, column, change.oldName, true) })
        }
        for (const [table, column] of HISTORY_COLUMNS) {
            textWork.push({ table, column, kind: 'history (not rewritten)', oldName: change.oldName, rows: await countMatches(table, column, change.oldName, false) })
        }
    }
    const hits = textWork.filter((w) => w.rows > 0)
    console.log(`\nText columns holding an old name: ${hits.length === 0 ? 'none' : ''}`)
    if (hits.length) console.table(hits)

    if (!apply) {
        console.log('\nDry run: nothing written.')
        return
    }

    await prisma.$transaction(async (tx) => {
        for (const change of changes) {
            await tx.$executeRawUnsafe(
                `UPDATE pbx_domains SET name = $2, "portalName" = $3, updated = now(), "updatedBy" = 'vgt-14-script' WHERE id = $1::uuid`,
                change.id, change.newName, change.newPortal,
            )
            if (change.oldName === change.newName) continue
            for (const [table, column] of EXACT_COLUMNS) {
                await tx.$executeRawUnsafe(
                    `UPDATE "${table}" SET "${column}" = $2 WHERE "${column}" = $1`,
                    change.oldName, change.newName,
                )
            }
            for (const [table, column] of EMBEDDED_COLUMNS) {
                await tx.$executeRawUnsafe(
                    `UPDATE "${table}" SET "${column}" = regexp_replace("${column}", $1, $2, 'g') WHERE "${column}" ~ $1`,
                    domainPattern(change.oldName), change.newName,
                )
            }
        }
    })

    await printDomains('pbx_domains after')
}

main()
    .catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
