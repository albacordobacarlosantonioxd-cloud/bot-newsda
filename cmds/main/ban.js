import { saveDatabase } from '../../core/system/initdb.js'
import { isOwnerJid } from '../../core/owner.js'
import { getTargetUserJid } from '../../core/user-jid.js'

const handler = async (m, { command, text, db, conn }) => {
    if (command === 'banlist') {
        if (m.isGroup) return m.reply('Por privacidad, consulta la lista de bloqueados en un chat privado.')
        const banned = Object.entries(db.users || {}).filter(([, user]) => user?.banned)
        if (!banned.length) return m.reply('No hay usuarios bloqueados.')
        return m.reply(`*Usuarios bloqueados (${banned.length})*\n${banned.slice(0, 40).map(([jid]) => `• ${jid}`).join('\n')}`)
    }

    const target = getTargetUserJid(m, text)
    if (!target) return m.reply(`Uso: .${command} @usuario`)
    const botJid = conn.user?.id || ''
    const targetAliases = Object.entries(db.userAliases || {})
        .filter(([, canonicalJid]) => canonicalJid === target)
        .map(([aliasJid]) => aliasJid)
    if (isOwnerJid([target, ...targetAliases], botJid, global.owner)) {
        return m.reply('No puedes bloquear ni desbloquear a un propietario.')
    }

    const user = db.users[target] ||= { premium: false }
    if (command === 'ban') {
        if (user.banned) return m.reply('Ese usuario ya está bloqueado.')
        const reason = m.mentionedJid?.length
            ? String(text || '').replace(/^@\S+\s*/, '').trim()
            : String(text || '').trim().split(/\s+/).slice(1).join(' ')
        const previous = {
            hadBanned: Object.hasOwn(user, 'banned'),
            banned: user.banned,
            hadReason: Object.hasOwn(user, 'banReason'),
            reason: user.banReason,
            hadBannedAt: Object.hasOwn(user, 'bannedAt'),
            bannedAt: user.bannedAt
        }
        user.banned = true
        user.banReason = reason
        user.bannedAt = Date.now()
        try {
            saveDatabase()
        } catch (error) {
            if (previous.hadBanned) user.banned = previous.banned
            else delete user.banned
            if (previous.hadReason) user.banReason = previous.reason
            else delete user.banReason
            if (previous.hadBannedAt) user.bannedAt = previous.bannedAt
            else delete user.bannedAt
            console.error('[BAN] No se pudo guardar el bloqueo:', error)
            return m.reply('No pude guardar el bloqueo; no se aplicó el cambio.')
        }
        return m.reply(`⛔ Usuario @${target.split('@')[0]} bloqueado${reason ? `: ${reason}` : '.'}`)
    }

    if (!user.banned) return m.reply('Ese usuario no está bloqueado.')
    const previous = {
        banned: user.banned,
        hadReason: Object.hasOwn(user, 'banReason'),
        reason: user.banReason,
        hadBannedAt: Object.hasOwn(user, 'bannedAt'),
        bannedAt: user.bannedAt
    }
    user.banned = false
    delete user.banReason
    delete user.bannedAt
    try {
        saveDatabase()
    } catch (error) {
        user.banned = previous.banned
        if (previous.hadReason) user.banReason = previous.reason
        if (previous.hadBannedAt) user.bannedAt = previous.bannedAt
        console.error('[BAN] No se pudo guardar el desbloqueo:', error)
        return m.reply('No pude guardar el desbloqueo; no se aplicó el cambio.')
    }
    return m.reply(`✅ Bloqueo retirado a @${target.split('@')[0]}.`)
}

handler.help = ['ban @usuario [motivo]', 'unban @usuario', 'banlist']
handler.tags = ['owner']
handler.command = ['ban', 'unban', 'banlist']
handler.owner = true

export default handler
