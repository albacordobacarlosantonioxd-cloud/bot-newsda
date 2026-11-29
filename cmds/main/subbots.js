import { getPremiumStatus } from '../../core/premium.js'
import { getTargetPhoneJid } from '../../core/user-jid.js'

const maskId = id => id.length > 4 ? `${'*'.repeat(id.length - 4)}${id.slice(-4)}` : id

const handler = async (m, { command, text }) => {
    const connections = global.conns instanceof Map ? global.conns : new Map()

    if (['subbots', 'listsubbots'].includes(command)) {
        if (!connections.size) return m.reply('No hay subbots conectados.')
        const lines = [...connections.keys()].slice(0, 40).map(id => {
            const phoneJid = `${id}@s.whatsapp.net`
            const userKey = global.db?.userAliases?.[phoneJid] || phoneJid
            const user = global.db?.users?.[userKey]
            const premium = getPremiumStatus(user)
            const label = premium.active
                ? ` — premium hasta ${premium.permanent ? 'permanente' : new Date(premium.premiumUntil).toLocaleDateString('es-MX')}`
                : ''
            return `• ${m.isGroup ? maskId(id) : id}${label}`
        })
        const remaining = connections.size > lines.length ? `\n… y ${connections.size - lines.length} más.` : ''
        return m.reply(`*Subbots conectados (${connections.size})*\n${lines.join('\n')}${remaining}`)
    }

    const target = getTargetPhoneJid(m, text)
    if (!target) return m.reply('Uso: .stopsubbot @usuario')
    const id = target.split('@')[0]
    const socket = connections.get(id)
    if (!socket) return m.reply('No encontré un subbot activo para esa cuenta.')

    try {
        socket.end(new Error('Subbot detenido por el propietario'))
    } catch (error) {
        console.error(`[SUBBOT ${id}] No se pudo cerrar el socket:`, error)
        return m.reply('No pude detener el subbot; revisa la consola.')
    }

    connections.delete(id)
    global.jndidb_code?.delete(id)
    global.jndidb_qr?.delete(id)
    return m.reply(`✅ Subbot ${m.isGroup ? maskId(id) : id} detenido. La sesión guardada no se eliminó.`)
}

handler.help = ['subbots', 'stopbot @usuario']
handler.tags = ['owner']
handler.command = ['subbots', 'listsubbots', 'stopbot', 'stopsubbot']
handler.owner = true

export default handler
