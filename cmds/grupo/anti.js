const settingByCommand = {
    antilink: ['antiLink', 'antienlaces'],
    antispam: ['antiSpam', 'antispam'],
    antisubbots: ['antiSubBots', 'antisubbots'],
    antifake: ['antiFake', 'antifake'],
    antifakes: ['antiFake', 'antifakes'],
    antidelete: ['antiDelete', 'antidelete'],
    antiviewonce: ['antiViewOnce', 'antiviewonce']
}

const normalizePrefixes = values => [...new Set(
    values.flatMap(value => value.split(','))
        .map(value => value.trim().replace(/^\+/, ''))
        .filter(value => /^\d{1,4}$/.test(value))
)]

const handler = async (m, { text, chat, command, isAdmins, isOwner }) => {
    if (!isAdmins && !isOwner) return m.reply('✨ *Solo administradores del grupo.*')

    if (command === 'anti') {
        return m.reply(
            '*PROTECCIONES DEL GRUPO*\n' +
            `• antilink: ${chat.antiLink ? 'ON' : 'OFF'}\n` +
            `• antispam: ${chat.antiSpam ? 'ON' : 'OFF'}\n` +
            `• antisubbots: ${chat.antiSubBots ? 'ON' : 'OFF'}\n` +
            `• antifake: ${chat.antiFake ? 'ON' : 'OFF'}\n` +
            `• antidelete: ${chat.antiDelete ? 'ON' : 'OFF'}\n` +
            `• antiviewonce: ${chat.antiViewOnce ? 'ON' : 'OFF'}`
        )
    }

    const [action, ...values] = String(text || '').trim().split(/\s+/).filter(Boolean)
    if (['antifake', 'antifakes'].includes(command) && action?.toLowerCase() === 'prefix') {
        if (!values.length) {
            const prefixes = Array.isArray(chat.antiFakePrefixes) ? chat.antiFakePrefixes : []
            return m.reply(prefixes.length
                ? `Prefijos permitidos: ${prefixes.map(prefix => `+${prefix}`).join(', ')}`
                : 'No hay prefijos configurados. Usa *.antifake prefix +52,+1*.')
        }
        const prefixes = normalizePrefixes(values)
        if (!prefixes.length) return m.reply('❌ Indica prefijos numéricos, por ejemplo *.antifake prefix +52,+1*.')
        chat.antiFakePrefixes = prefixes
        return m.reply(`✅ Prefijos configurados: ${prefixes.map(prefix => `+${prefix}`).join(', ')}. Las cuentas fuera de esos prefijos solo se señalarán para revisión.`)
    }

    const [setting, label] = settingByCommand[command] || []
    if (!setting) return m.reply('Comando de protección desconocido.')
    const normalizedAction = String(action || '').toLowerCase()
    if (!['on', 'off', 'enable', 'disable'].includes(normalizedAction)) {
        return m.reply(`Usa *.${command} on* o *.${command} off*.`)
    }
    const enabled = normalizedAction === 'on' || normalizedAction === 'enable'
    if (['antifake', 'antifakes'].includes(command) && enabled && !(chat.antiFakePrefixes || []).length) {
        return m.reply('Configura primero los prefijos permitidos: *.antifake prefix +52,+1*.')
    }

    chat[setting] = enabled
    return m.reply(`🛡️ ${label} ${enabled ? 'activado' : 'desactivado'} en este grupo.`)
}

handler.help = [
    'anti', 'antilink on/off', 'antispam on/off', 'antisubbots on/off',
    'antifake on/off', 'antifake prefix <códigos>', 'antidelete on/off', 'antiviewonce on/off'
]
handler.tags = ['group']
handler.command = ['anti', ...Object.keys(settingByCommand)]
handler.group = true
handler.admin = true

export default handler
