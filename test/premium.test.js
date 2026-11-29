import assert from 'node:assert/strict'
import test from 'node:test'
import {
    commitPremiumToken,
    createPremiumToken,
    getPremiumStatus,
    grantPremium,
    parsePremiumDuration,
    releasePremiumToken,
    reservePremiumToken,
    rollbackPremiumToken,
    revokePremium,
    revokePremiumToken
} from '../core/premium.js'
import { loadDatabase, normalizeDatabase } from '../core/system/initdb.js'
import { getTargetPhoneJid, getTargetUserJid } from '../core/user-jid.js'

const DAY_MS = 24 * 60 * 60 * 1000

test('premium duration accepts days and months within the six-month limit', () => {
    assert.deepEqual(parsePremiumDuration('1d'), { days: 1, milliseconds: DAY_MS })
    assert.deepEqual(parsePremiumDuration('40 d'), { days: 40, milliseconds: 40 * DAY_MS })
    assert.deepEqual(parsePremiumDuration('6m'), { days: 180, milliseconds: 180 * DAY_MS })
    assert.equal(parsePremiumDuration('0d'), null)
    assert.equal(parsePremiumDuration('181d'), null)
    assert.equal(parsePremiumDuration('7m'), null)
})

test('premium token is hashed, reserved once, and grants premium on commit', () => {
    const database = {}
    const now = 1_800_000_000_000
    const token = createPremiumToken(6 * DAY_MS, 'owner@s.whatsapp.net', database, now)
    assert.match(token, /^CHARLY-[A-Z0-9]{10}$/)
    assert.equal(JSON.stringify(database.premiumTokens).includes(token), false)

    assert.deepEqual(reservePremiumToken(` ${token.toLowerCase()} `, 'user@s.whatsapp.net', database, now), {
        ok: true,
        durationMs: 6 * DAY_MS
    })
    assert.deepEqual(reservePremiumToken(token, 'another@s.whatsapp.net', database, now), {
        ok: false,
        reason: 'busy'
    })

    const user = { premium: false }
    const result = commitPremiumToken(token, 'user@s.whatsapp.net', user, database, now)
    assert.equal(result.premiumUntil, now + 6 * DAY_MS)
    assert.equal(user.premium, true)
    assert.equal(user.premiumUntil, now + 6 * DAY_MS)
    assert.equal(reservePremiumToken(token, 'another@s.whatsapp.net', database, now).reason, 'used')
})

test('premium reservations can be retried after failure and revoked before use', () => {
    const database = {}
    const token = createPremiumToken(DAY_MS, 'owner', database, 1_800_000_000_000)
    assert.equal(reservePremiumToken(token, 'user', database, 1_800_000_000_000).ok, true)
    assert.equal(releasePremiumToken(token, 'user', database), true)
    assert.equal(reservePremiumToken(token, 'user', database, 1_800_000_000_000).ok, true)
    assert.equal(revokePremiumToken(token, database, 1_800_000_000_000), 'ok')
    assert.equal(reservePremiumToken(token, 'user', database, 1_800_000_000_000).reason, 'revoked')
})

test('a failed premium persistence can roll back its token claim', () => {
    const database = {}
    const now = 1_800_000_000_000
    const token = createPremiumToken(DAY_MS, 'owner', database, now)
    reservePremiumToken(token, 'user', database, now)
    const user = { premium: false }
    const snapshot = { hadPremium: true, premium: false, hadPremiumUntil: false }
    commitPremiumToken(token, 'user', user, database, now)

    assert.equal(rollbackPremiumToken(token, 'user', user, snapshot, database), true)
    assert.deepEqual(user, { premium: false })
    assert.equal(releasePremiumToken(token, 'user', database), true)
    assert.equal(reservePremiumToken(token, 'user', database, now + 1).ok, true)
})

test('direct premium grants extend active access and revocation clears it', () => {
    const now = 1_800_000_000_000
    const user = { premium: true, premiumUntil: now + 10 * DAY_MS }
    assert.equal(grantPremium(user, 5 * DAY_MS, now), now + 15 * DAY_MS)
    assert.equal(getPremiumStatus(user, now).active, true)
    assert.equal(revokePremium(user), true)
    assert.deepEqual(getPremiumStatus(user, now), { active: false, permanent: false, premiumUntil: null })
})

test('phone JIDs resolve to existing user records when Baileys supplies a LID sender', () => {
    const previousDatabase = global.db
    const phoneJid = '15551234567@s.whatsapp.net'
    const lidJid = '15559999999@lid'
    global.db = normalizeDatabase({
        users: { [phoneJid]: { premium: true, premiumUntil: 1_900_000_000_000 } },
        chats: {},
        stats: {},
        settings: {}
    })

    try {
        loadDatabase({
            sender: lidJid,
            key: { participantPn: phoneJid },
            chat: lidJid,
            isGroup: false,
            pushName: 'Premium user'
        })
        assert.equal(global.db.users[lidJid].premium, true)
        assert.equal(global.db.users[lidJid].premiumUntil, 1_900_000_000_000)
        assert.equal(global.db.userAliases[phoneJid], lidJid)
        assert.equal(global.db.users[phoneJid], undefined)
        assert.equal(getTargetUserJid({ mentionedJid: [phoneJid] }), lidJid)
        assert.equal(getTargetPhoneJid({ mentionedJid: [lidJid] }), phoneJid)
    } finally {
        global.db = previousDatabase
    }
})
