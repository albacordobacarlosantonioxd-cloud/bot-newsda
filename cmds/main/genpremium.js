import { saveDatabase } from '../../core/system/initdb.js'
import {
    createPremiumToken,
    formatPremiumDuration,
    getPremiumStatus,
    grantPremium,
    parsePremiumDuration,
    revokePremium,
    revokePremiumToken,
    restorePremiumToken
} from '../../core/premium.js'
import { getTargetUserJid } from '../../core/user-jid.js'

const durationHelp = 'Usa una duración de 1d a 180d o de 1m a 6m.'

function snapshotPremium(user) {
    return {
        hadPremium: Object.hasOwn(user, 'premium'),
        premium: user.premium,
        hadPremiumUntil: Object.hasOwn(user, 'premiumUntil'),
        premiumUntil: user.premiumUntil
    }
}

function restorePremium(user, snapshot) {
    if (snapshot.hadPremium) user.premium = snapshot.premium
    else delete user.premium
    if (snapshot.hadPremiumUntil) user.premiumUntil = snapshot.premiumUntil
    else delete user.premiumUntil
}

const handler = async (m, { command, text, db }) => {
    const args = String(text || '').trim().split(/\s+/).filter(Boolean)

    if (['genpremium', 'premiumtoken'].includes(command)) {
        if (m.isGroup) return m.reply('Por seguridad, genera tokens premium en un chat privado.')
        const duration = parsePremiumDuration(text)
        if (!duration) return m.reply(`Indica la duración del token. Ejemplo: .genpremium 6d\n${durationHelp}`)

        const token = createPremiumToken(duration.milliseconds, m.sender, db)
        try {
            saveDatabase()
        } catch (error) {
            revokePremiumToken(token, db)
            console.error('[PREMIUM] No se pudo guardar el token generado:', error)
            return m.reply('No pude guardar el token premium; no se generó un código para entregar.')
        }
        return m.reply(`🎟️ Token premium de un solo uso (${formatPremiumDuration(duration.milliseconds)}):\n\n${token}\n\nCanje: .code premium ${token}`)
    }

    if (['addpremium', 'premiumadd'].includes(command)) {
        const target = getTargetUserJid(m, text)
        const duration = args.map(parsePremiumDuration).find(Boolean)
        if (!target || !duration) return m.reply(`Uso: .addpremium @usuario 30d\n${durationHelp}`)

        const user = db.users[target] ||= { premium: false }
        const previousPremium = snapshotPremium(user)
        const premiumUntil = grantPremium(user, duration.milliseconds)
        if (premiumUntil === null) return m.reply('Esa cuenta ya tiene premium permanente.')
        try {
            saveDatabase()
        } catch (error) {
            restorePremium(user, previousPremium)
            console.error('[PREMIUM] No se pudo guardar la asignación:', error)
            return m.reply('No pude guardar el acceso premium; no se aplicó el cambio.')
        }
        return m.reply(`✅ Premium activado para @${target.split('@')[0]} hasta ${new Date(premiumUntil).toLocaleString('es-MX')}.`)
    }

    if (['delpremium', 'premiumdel'].includes(command)) {
        const target = getTargetUserJid(m, text)
        if (!target) return m.reply('Uso: .delpremium @usuario')
        const user = db.users[target]
        if (!user || !getPremiumStatus(user).active) return m.reply('Esa cuenta no tiene premium activo.')

        const previousPremium = snapshotPremium(user)
        revokePremium(user)
        try {
            saveDatabase()
        } catch (error) {
            restorePremium(user, previousPremium)
            console.error('[PREMIUM] No se pudo guardar el retiro:', error)
            return m.reply('No pude guardar el retiro de premium; no se aplicó el cambio.')
        }
        return m.reply(`✅ Premium retirado de @${target.split('@')[0]}.`)
    }

    if (['premiumlist', 'premiums'].includes(command)) {
        if (m.isGroup) return m.reply('Por privacidad, consulta la lista premium en un chat privado.')
        const entries = Object.entries(db.users || {})
            .map(([jid, user]) => ({ jid, user, status: getPremiumStatus(user) }))
            .filter(entry => entry.status.active)
        if (!entries.length) return m.reply('No hay cuentas premium activas.')

        const lines = entries.slice(0, 40).map(({ jid, status }) => {
            const expiry = status.permanent
                ? 'permanente'
                : new Date(status.premiumUntil).toLocaleString('es-MX')
            return `• ${jid.split('@')[0]} — ${expiry}`
        })
        const remaining = entries.length > lines.length ? `\n… y ${entries.length - lines.length} más.` : ''
        return m.reply(`*Premium activo (${entries.length})*\n${lines.join('\n')}${remaining}`)
    }

    if (['revokepremium', 'revoketoken'].includes(command)) {
        if (m.isGroup) return m.reply('Por seguridad, revoca tokens premium en un chat privado.')
        const token = args[0]
        if (!token) return m.reply('Uso: .revokepremium <token>')

        const result = revokePremiumToken(token, db)
        if (result === 'invalid') return m.reply('No encontré ese token.')
        if (result === 'used') return m.reply('Ese token ya fue canjeado; retira el premium de la cuenta si hace falta.')
        if (result === 'revoked') return m.reply('Ese token ya estaba revocado.')

        try {
            saveDatabase()
        } catch (error) {
            restorePremiumToken(token, db)
            console.error('[PREMIUM] No se pudo guardar la revocación:', error)
            return m.reply('No pude guardar la revocación; el token sigue disponible.')
        }
        return m.reply('✅ Token premium revocado.')
    }

    return m.reply('Comando premium no reconocido.')
}

handler.help = [
    'genpremium <1d-6m>',
    'addpremium @usuario <duración>',
    'delpremium @usuario',
    'premiumlist',
    'revokepremium <token>'
]
handler.tags = ['owner']
handler.command = [
    'genpremium', 'premiumtoken',
    'addpremium', 'premiumadd',
    'delpremium', 'premiumdel',
    'premiumlist', 'premiums',
    'revokepremium', 'revoketoken'
]
handler.owner = true

export default handler
