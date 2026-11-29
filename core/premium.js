import { createHash, randomInt } from 'node:crypto'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_PREMIUM_DAYS = 180
const RESERVATION_TIMEOUT_MS = 5 * 60 * 1000
const TOKEN_PREFIX = 'CHARLY-'
const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const TOKEN_LENGTH = 10

function tokenDigest(token) {
    return createHash('sha256').update(String(token || '').trim().toUpperCase()).digest('hex')
}

function getTokenStore(database) {
    if (!database || typeof database !== 'object' || Array.isArray(database)) {
        throw new Error('La base de datos no está disponible.')
    }
    if (!database.premiumTokens || typeof database.premiumTokens !== 'object' || Array.isArray(database.premiumTokens)) {
        database.premiumTokens = {}
    }
    return database.premiumTokens
}

export function parsePremiumDuration(value) {
    const match = String(value || '').trim().match(/^(\d+)\s*(d|days?|m|mo|months?)?$/i)
    if (!match) return null

    const amount = Number(match[1])
    const unit = (match[2] || 'd').toLowerCase()
    const days = amount * (unit.startsWith('m') ? 30 : 1)
    if (!Number.isSafeInteger(days) || days < 1 || days > MAX_PREMIUM_DAYS) return null

    return { days, milliseconds: days * DAY_MS }
}

export function formatPremiumDuration(milliseconds) {
    const days = Math.round(Number(milliseconds) / DAY_MS)
    return days % 30 === 0 ? `${days / 30}m` : `${days}d`
}

export function createPremiumToken(durationMs, createdBy, database = global.db, now = Date.now()) {
    if (!Number.isSafeInteger(durationMs) || durationMs < DAY_MS || durationMs > MAX_PREMIUM_DAYS * DAY_MS) {
        throw new Error('La duración premium debe estar entre 1 y 180 días.')
    }

    const tokens = getTokenStore(database)
    let token
    let digest
    do {
        const suffix = Array.from({ length: TOKEN_LENGTH }, () => TOKEN_ALPHABET[randomInt(TOKEN_ALPHABET.length)]).join('')
        token = `${TOKEN_PREFIX}${suffix}`
        digest = tokenDigest(token)
    } while (tokens[digest])

    tokens[digest] = {
        durationMs,
        createdAt: now,
        createdBy: String(createdBy || ''),
        claimedAt: null,
        claimedBy: null,
        revokedAt: null,
        reservedAt: null,
        reservedBy: null
    }
    return token
}

export function reservePremiumToken(token, claimant, database = global.db, now = Date.now()) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record) return { ok: false, reason: 'invalid' }
    if (record.claimedAt) return { ok: false, reason: 'used' }
    if (record.revokedAt) return { ok: false, reason: 'revoked' }
    if (!Number.isSafeInteger(record.durationMs) || record.durationMs < DAY_MS || record.durationMs > MAX_PREMIUM_DAYS * DAY_MS) {
        return { ok: false, reason: 'invalid' }
    }

    const reservedAt = Number(record.reservedAt)
    const reservationExpired = !Number.isFinite(reservedAt) || reservedAt <= now - RESERVATION_TIMEOUT_MS
    if (record.reservedAt && !reservationExpired) return { ok: false, reason: 'busy' }

    record.reservedAt = now
    record.reservedBy = String(claimant || '')
    return { ok: true, durationMs: record.durationMs }
}

export function releasePremiumToken(token, claimant, database = global.db) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record || record.claimedAt || record.reservedBy !== String(claimant || '')) return false

    record.reservedAt = null
    record.reservedBy = null
    return true
}

export function commitPremiumToken(token, claimant, user, database = global.db, now = Date.now()) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record || record.claimedAt || record.revokedAt || record.reservedBy !== String(claimant || '')) {
        throw new Error('El token premium ya no está disponible.')
    }
    if (!user || typeof user !== 'object' || Array.isArray(user)) {
        throw new Error('No se encontró el perfil del usuario que reclama el token.')
    }

    const status = getPremiumStatus(user, now)
    if (status.permanent) throw new Error('La cuenta ya tiene premium permanente.')

    const startAt = status.active ? status.premiumUntil : now
    const premiumUntil = startAt + record.durationMs
    user.premium = true
    user.premiumUntil = premiumUntil
    record.claimedAt = now
    record.claimedBy = String(claimant || '')
    record.reservedAt = null
    record.reservedBy = null

    return { premiumUntil, durationMs: record.durationMs }
}

export function rollbackPremiumToken(token, claimant, user, previousPremium, database = global.db) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record || record.claimedBy !== String(claimant || '') || !user || typeof user !== 'object') return false

    record.claimedAt = null
    record.claimedBy = null
    record.reservedAt = Date.now()
    record.reservedBy = String(claimant || '')
    if (previousPremium?.hadPremium) user.premium = previousPremium.premium
    else delete user.premium
    if (previousPremium?.hadPremiumUntil) user.premiumUntil = previousPremium.premiumUntil
    else delete user.premiumUntil
    return true
}

export function revokePremiumToken(token, database = global.db, now = Date.now()) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record) return 'invalid'
    if (record.claimedAt) return 'used'
    if (record.revokedAt) return 'revoked'

    record.revokedAt = now
    record.reservedAt = null
    record.reservedBy = null
    return 'ok'
}

export function restorePremiumToken(token, database = global.db) {
    const record = getTokenStore(database)[tokenDigest(token)]
    if (!record || record.claimedAt || !record.revokedAt) return false
    record.revokedAt = null
    return true
}

export function getPremiumStatus(user, now = Date.now()) {
    if (!user || user.premium !== true) return { active: false, permanent: false, premiumUntil: null }
    if (user.premiumUntil === undefined || user.premiumUntil === null) {
        return { active: true, permanent: true, premiumUntil: null }
    }

    const premiumUntil = Number(user.premiumUntil)
    if (!Number.isFinite(premiumUntil) || premiumUntil <= now) {
        return { active: false, permanent: false, premiumUntil: null }
    }
    return { active: true, permanent: false, premiumUntil }
}

export function grantPremium(user, durationMs, now = Date.now()) {
    if (!user || typeof user !== 'object' || Array.isArray(user)) {
        throw new Error('No se encontró el perfil del usuario.')
    }
    if (!Number.isSafeInteger(durationMs) || durationMs < DAY_MS || durationMs > MAX_PREMIUM_DAYS * DAY_MS) {
        throw new Error('La duración premium debe estar entre 1 y 180 días.')
    }

    const status = getPremiumStatus(user, now)
    if (status.permanent) return null

    const startAt = status.active ? status.premiumUntil : now
    user.premium = true
    user.premiumUntil = startAt + durationMs
    return user.premiumUntil
}

export function revokePremium(user) {
    if (!user || typeof user !== 'object' || Array.isArray(user)) return false
    user.premium = false
    delete user.premiumUntil
    return true
}
