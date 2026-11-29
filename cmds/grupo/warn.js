const getTarget = m => m.mentionedJid?.[0] || m.quoted?.sender || ''

const handler = async (m, { conn, text, chat, command, isAdmins, isOwner }) => {
    if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')
    if (!isAdmins && !isOwner) return m.reply('Solo administradores pueden gestionar advertencias.')

    if (!chat.warnings || typeof chat.warnings !== 'object' || Array.isArray(chat.warnings)) {
        chat.warnings = {}
    }

    if (['warnlist', 'listaadv', 'listadv', 'advlist', 'advlista'].includes(command)) {
        const entries = Object.entries(chat.warnings)
            .filter(([jid, count]) => jid.includes('@') && Number.isSafeInteger(count) && count > 0)
            .sort((a, b) => b[1] - a[1])
        if (!entries.length) return m.reply('No hay advertencias registradas en este grupo.')
        return conn.sendMessage(m.chat, {
            text: `⚠️ *ADVERTENCIAS*\n${entries.map(([jid, count]) => `• @${jid.split('@')[0]}: ${count}`).join('\n')}`,
            mentions: entries.map(([jid]) => jid)
        }, { quoted: m })
    }

    const target = getTarget(m)
    if (!target.includes('@')) return m.reply('Etiqueta a un miembro o responde a uno de sus mensajes.')
    const current = Number.isSafeInteger(chat.warnings[target]) && chat.warnings[target] > 0
        ? chat.warnings[target]
        : 0

    if (['unwarn', 'unadv', 'quitaradv'].includes(command)) {
        if (!current) return m.reply('Ese miembro no tiene advertencias.')
        if (current === 1) delete chat.warnings[target]
        else chat.warnings[target] = current - 1
        return conn.sendMessage(m.chat, {
            text: `✅ Se quitó una advertencia a @${target.split('@')[0]}.`,
            mentions: [target]
        }, { quoted: m })
    }

    const reason = String(text || '').trim()
    chat.warnings[target] = Math.min(current + 1, 100)
    return conn.sendMessage(m.chat, {
        text: `⚠️ @${target.split('@')[0]} recibió una advertencia (${chat.warnings[target]}).` +
            (reason ? `\nMotivo: ${reason}` : ''),
        mentions: [target]
    }, { quoted: m })
}

handler.help = ['warn @usuario [motivo]', 'warnlist', 'unwarn @usuario']
handler.tags = ['group']
handler.command = [
    'warn', 'adv', 'advertir',
    'warnlist', 'listaadv', 'listadv', 'advlist', 'advlista',
    'unwarn', 'unadv', 'quitaradv'
]
handler.group = true
handler.admin = true

export default handler
