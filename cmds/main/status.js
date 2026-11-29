import fs from 'node:fs'
import path from 'node:path'

function formatUptime(seconds) {
    const total = Math.floor(seconds)
    const days = Math.floor(total / 86400)
    const hours = Math.floor((total % 86400) / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const remaining = total % 60
    return [days && `${days}d`, `${hours}h`, `${minutes}m`, `${remaining}s`].filter(Boolean).join(' ')
}

function getBackupCount() {
    const backupDirectory = path.join(process.cwd(), 'backups')
    if (!fs.existsSync(backupDirectory)) return 0
    return fs.readdirSync(backupDirectory)
        .filter(name => /^database-\d{4}-\d{2}-\d{2}\.json$/.test(name))
        .length
}

function getCommandModuleCount(directory = path.join(process.cwd(), 'cmds')) {
    if (!fs.existsSync(directory)) return 0
    return fs.readdirSync(directory, { withFileTypes: true })
        .reduce((count, entry) => {
            const entryPath = path.join(directory, entry.name)
            if (entry.isDirectory()) return count + getCommandModuleCount(entryPath)
            return count + Number(entry.isFile() && entry.name.endsWith('.js'))
        }, 0)
}

const handler = async (m, { conn, isOwner }) => {
    if (!isOwner) return m.reply('Solo el propietario puede consultar el estado del bot.')

    const databasePath = path.join(process.cwd(), 'database.json')
    const database = global.db || {}
    const memoryMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1)
    const commandModuleCount = getCommandModuleCount()
    const databaseStatus = fs.existsSync(databasePath) ? 'Disponible' : 'No encontrada'
    const evoStatus = process.env.EVO_API_KEY?.trim() ? 'Clave configurada' : 'Clave no configurada'
    const connectionStatus = conn?.user?.id ? 'Conectado' : 'Desconectado'

    return m.reply([
        '*Estado de Charly Bot*',
        `WhatsApp: ${connectionStatus}`,
        `Activo: ${formatUptime(process.uptime())}`,
        `Memoria: ${memoryMb} MB`,
        `Módulos de comandos: ${commandModuleCount}`,
        `Usuarios: ${Object.keys(database.users || {}).length} · Grupos: ${Object.keys(database.chats || {}).length}`,
        `Base de datos: ${databaseStatus}`,
        `Respaldos: ${getBackupCount()}/4`,
        `Evo: ${evoStatus}`
    ].join('\n'))
}

handler.help = ['status']
handler.tags = ['owner']
handler.command = ['status', 'botstatus']
handler.owner = true

export default handler
