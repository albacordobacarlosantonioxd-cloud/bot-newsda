import {
    getAutoReplySettings,
    MAX_AUTO_REPLY_RULES,
    normalizeAutoReplyText
} from '../../core/auto-reply.js'

const handler = async (m, { text, db, isOwner, isAdmins }) => {
    if (m.isGroup ? !(isAdmins || isOwner) : !isOwner) {
        return m.reply(m.isGroup
            ? 'Solo un administrador del grupo puede configurar el autorespondedor.'
            : 'Solo el propietario puede configurar el autorespondedor privado.')
    }

    const input = String(text || '').trim()
    const action = input.split(/\s+/)[0]?.toLowerCase()
    const settings = getAutoReplySettings(db, m.chat)

    if (['on', 'enable', 'activar'].includes(action)) {
        settings.autoReplyEnabled = true
        return m.reply('✅ Autorespondedor activado para este chat.')
    }
    if (['off', 'disable', 'desactivar'].includes(action)) {
        settings.autoReplyEnabled = false
        return m.reply('✅ Autorespondedor desactivado para este chat.')
    }
    if (['list', 'lista'].includes(action)) {
        const rules = settings.autoReplyRules
        if (!rules.length) return m.reply('No hay respuestas configuradas. Usa `.autoreply add palabra => respuesta`.')
        const lines = rules.map((rule, index) => `${index + 1}. *${rule.keyword}* → ${rule.response}`)
        return m.reply(`🤖 *RESPUESTAS AUTOMÁTICAS* (${settings.autoReplyEnabled ? 'ON' : 'OFF'})\n${lines.join('\n')}`)
    }
    if (action === 'add' || action === 'agregar') {
        const match = input.match(/^(?:add|agregar)\s+(.+?)\s*=>\s*(.+)$/i)
        if (!match) return m.reply('Formato: `.autoreply add palabra clave => respuesta`.')
        const keyword = match[1].trim()
        const response = match[2].trim()
        if (keyword.length < 2 || keyword.length > 50) return m.reply('La palabra clave debe tener entre 2 y 50 caracteres.')
        if (!response || response.length > 500) return m.reply('La respuesta debe tener entre 1 y 500 caracteres.')
        if (settings.autoReplyRules.some(rule => normalizeAutoReplyText(rule.keyword) === normalizeAutoReplyText(keyword))) {
            return m.reply('Ya existe una regla para esa palabra clave. Elimínala primero para reemplazarla.')
        }
        if (settings.autoReplyRules.length >= MAX_AUTO_REPLY_RULES) {
            return m.reply(`Solo puedes guardar ${MAX_AUTO_REPLY_RULES} reglas por chat.`)
        }
        settings.autoReplyRules.push({ keyword, response })
        return m.reply(`✅ Regla agregada: *${keyword}* → ${response}`)
    }
    if (action === 'remove' || action === 'eliminar') {
        const keyword = input.replace(/^(?:remove|eliminar)\s+/i, '').trim()
        if (!keyword) return m.reply('Indica la palabra clave que quieres eliminar.')
        const index = settings.autoReplyRules.findIndex(rule =>
            normalizeAutoReplyText(rule.keyword) === normalizeAutoReplyText(keyword)
        )
        if (index < 0) return m.reply('No encontré esa palabra clave.')
        settings.autoReplyRules.splice(index, 1)
        return m.reply(`✅ Regla eliminada: *${keyword}*.`)
    }

    return m.reply(
        '*Autorespondedor por chat*\n' +
        '• `.autoreply on/off` — activar o desactivar\n' +
        '• `.autoreply add palabra clave => respuesta` — agregar una regla\n' +
        '• `.autoreply remove palabra clave` — quitar una regla\n' +
        '• `.autoreply list` — ver reglas\n' +
        'En grupos solo pueden configurarlo administradores; en privado, el propietario.'
    )
}

handler.help = ['autoreply on/off', 'autoreply add palabra => respuesta', 'autoreply remove palabra', 'autoreply list']
handler.tags = ['main']
handler.command = ['autoreply', 'autoresponder']

export default handler
