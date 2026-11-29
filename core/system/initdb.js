import fs from 'fs'
import path from 'path'
import { normalizeUserJid } from '../user-jid.js'

/**
 * 🗄️ SISTEMA DE BASE DE DATOS - Charly-Bot Maestro V2
 * Ubicación: core/system/initdb.js
 */

const dbPath = path.join(process.cwd(), 'database.json')
const backupsPath = path.join(process.cwd(), 'backups')
const backupRetention = 4

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value)

export function normalizeDatabase(database = {}) {
    const source = isRecord(database) ? database : {}
    const legacyData = isRecord(source.data) ? source.data : {}
    const users = isRecord(source.users) ? source.users : {}
    const legacyUsers = isRecord(legacyData.users) ? legacyData.users : {}
    const chats = isRecord(source.chats) ? source.chats : {}
    const legacyChats = isRecord(legacyData.chats) ? legacyData.chats : {}
    const stats = isRecord(source.stats) ? source.stats : {}
    const legacyStats = isRecord(legacyData.stats) ? legacyData.stats : {}
    const settings = isRecord(source.settings) ? source.settings : {}
    const legacySettings = isRecord(legacyData.settings) ? legacyData.settings : {}
    const normalized = {
        ...source,
        users: { ...users, ...legacyUsers },
        chats: { ...chats, ...legacyChats },
        stats: { totalCommands: 0, startTime: Date.now(), ...stats, ...legacyStats },
        settings: { status: true, pconly: false, gconly: false, anticall: true, antiPrivate: false, statusSaver: false, ...settings, ...legacySettings },
        premiumTokens: isRecord(source.premiumTokens) ? source.premiumTokens : {},
        userAliases: isRecord(source.userAliases) ? source.userAliases : {}
    }

    delete normalized.data
    return normalized
}

export function saveDatabase() {
    const temporaryPath = `${dbPath}.${process.pid}.tmp`
    try {
        fs.writeFileSync(temporaryPath, JSON.stringify(global.db, null, 2))
        fs.renameSync(temporaryPath, dbPath)
    } catch (error) {
        try {
            fs.rmSync(temporaryPath, { force: true })
        } catch {}
        throw error
    }
}

export function createDatabaseBackup({
    sourcePath = dbPath,
    backupDirectory = backupsPath,
    retention = backupRetention,
    now = new Date()
} = {}) {
    if (!Number.isInteger(retention) || retention < 1) {
        throw new Error('La retención de respaldos debe ser un entero positivo.')
    }
    if (!fs.existsSync(sourcePath)) throw new Error('No existe la base de datos para respaldar.')

    fs.mkdirSync(backupDirectory, { recursive: true })
    const backupName = `database-${now.toISOString().slice(0, 10)}.json`
    const backupPath = path.join(backupDirectory, backupName)
    const temporaryPath = `${backupPath}.${process.pid}.tmp`

    if (!fs.existsSync(backupPath)) {
        try {
            fs.copyFileSync(sourcePath, temporaryPath)
            fs.renameSync(temporaryPath, backupPath)
        } finally {
            try {
                fs.rmSync(temporaryPath, { force: true })
            } catch {}
        }
    }

    const backups = fs.readdirSync(backupDirectory)
        .filter(name => /^database-\d{4}-\d{2}-\d{2}\.json$/.test(name))
        .sort((left, right) => right.localeCompare(left))
    for (const outdated of backups.slice(retention)) {
        fs.unlinkSync(path.join(backupDirectory, outdated))
    }

    return backupPath
}

/**
 * 📈 LÓGICA DE NIVELES Y XP
 */
export const MAX_LEVEL = 500

const xpRange = (level, multiplier = 36) => {
    if (level < 0) return { min: -1, xp: 0, max: -1 }
    let min = Math.pow(level, 2) * multiplier
    let xp = Math.pow(level + 1, 2) * multiplier - min
    let max = min + xp
    return { min, max, xp }
}

export function addExperience(user, amount = 10) {
    if (!user || typeof user !== 'object') return 0

    const storedLevel = Number(user.level)
    const storedExp = Number(user.exp)
    const reward = Number(amount)
    user.level = Math.min(MAX_LEVEL, Math.max(0, Number.isFinite(storedLevel) ? Math.floor(storedLevel) : 0))
    user.exp = Math.max(0, Number.isFinite(storedExp) ? storedExp : 0)
    user.exp = Math.min(xpRange(MAX_LEVEL).min, user.exp + (user.level < MAX_LEVEL && Number.isFinite(reward) ? Math.max(0, reward) : 0))

    while (user.level < MAX_LEVEL && user.exp >= xpRange(user.level).max) {
        user.level++
    }

    return user.level
}

const initDB = () => {
    const databaseExists = fs.existsSync(dbPath)
    let database = {}
    let needsMigration = false
    let loadFailed = false
    try {
        if (databaseExists) {
            database = JSON.parse(fs.readFileSync(dbPath, 'utf8'))
            needsMigration = isRecord(database) && Object.hasOwn(database, 'data')
        }
    } catch (e) {
        loadFailed = true
        console.error('⚠️ [ERROR DB] No se pudo leer la base de datos:', e)
    }

    global.db = normalizeDatabase(database)
    try {
        if (loadFailed && databaseExists) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
            const recoveryPath = path.join(backupsPath, `database-corrupt-${timestamp}.json`)
            fs.mkdirSync(backupsPath, { recursive: true })
            fs.copyFileSync(dbPath, recoveryPath)
        }
        if (!databaseExists || needsMigration || loadFailed) {
            saveDatabase()
            if (!databaseExists) console.log('📂 [SISTEMA] Base de datos inicializada.')
        }
        createDatabaseBackup()
    } catch (error) {
        console.error('⚠️ [ERROR DB] No se pudo guardar o respaldar la base de datos:', error)
    }

    // Guardado automático cada 45 segundos
    const saveInterval = setInterval(() => {
        try {
            saveDatabase()
        } catch (err) {
            console.error('⚠️ [ERROR DB] Falló el guardado automático:', err)
        }
    }, 45000)
    saveInterval.unref?.()

    const backupInterval = setInterval(() => {
        try {
            saveDatabase()
            createDatabaseBackup()
        } catch (error) {
            console.error('⚠️ [ERROR DB] Falló el respaldo diario:', error)
        }
    }, 24 * 60 * 60 * 1000)
    backupInterval.unref?.()
}

const loadDatabase = (m) => {
    try {
        if (!global.db || global.db.data || !isRecord(global.db.users) || !isRecord(global.db.chats) || !isRecord(global.db.stats) || !isRecord(global.db.settings)) {
            global.db = normalizeDatabase(global.db)
        }
        if (!isRecord(global.db.premiumTokens)) global.db.premiumTokens = {}
        if (!isRecord(global.db.userAliases)) global.db.userAliases = {}
        if (typeof global.db.settings.statusSaver !== 'boolean') global.db.settings.statusSaver = false
        const senderJid = typeof m.sender === 'string' ? m.sender : ''
        const senderAliases = [...new Set([
            senderJid,
            normalizeUserJid(senderJid),
            normalizeUserJid(m.key?.participantPn),
            normalizeUserJid(m.key?.senderPn)
        ].filter(Boolean))]
        if (senderJid) {
            for (const alias of senderAliases) global.db.userAliases[alias] = senderJid
        }
        if (typeof m.chat === 'string') {
            if (!isRecord(global.db.chats[m.chat])) global.db.chats[m.chat] = {}
            const chatSettings = global.db.chats[m.chat]
            if (typeof chatSettings.autoReplyEnabled !== 'boolean') chatSettings.autoReplyEnabled = false
            if (!Array.isArray(chatSettings.autoReplyRules)) chatSettings.autoReplyRules = []
        }
        const isNumber = x => typeof x === 'number' && !isNaN(x)
        let user = global.db.users[m.sender]
        if (!isRecord(user)) {
            user = senderAliases
                .map(alias => global.db.users[alias])
                .find(isRecord) || {}
        }
        for (const alias of senderAliases) {
            if (alias === m.sender || !isRecord(global.db.users[alias])) continue
            user = { ...global.db.users[alias], ...user }
            delete global.db.users[alias]
        }
        global.db.users[m.sender] = user
        if (user) {
            // --- CAMPOS RPG ---
            if (!isNumber(user.exp)) user.exp = 0
            if (!isNumber(user.level)) user.level = 0
            if (!isNumber(user.limit)) user.limit = 15
            if (!isNumber(user.money)) user.money = 0
            if (!isNumber(user.lastwork)) user.lastwork = 0 // Tiempo del comando work
            if (!isNumber(user.lastDaily)) user.lastDaily = 0
            if (!isNumber(user.lastRw)) user.lastRw = 0
            if (!isRecord(user.inventory)) user.inventory = {}
            if (typeof user.economyOrder !== 'string') user.economyOrder = ''
            if (!Array.isArray(user.claimedCharacters)) user.claimedCharacters = []
            if (!isNumber(user.comandos)) user.comandos = 0

            // --- SISTEMA AFK ---
            if (!isNumber(user.afk)) user.afk = -1
            if (!('afkReason' in user)) user.afkReason = ''

            // --- PERFIL SOCIAL ---
            if (!('registered' in user)) user.registered = false
            if (!('birth' in user)) user.birth = 'No definido'
            if (!('pasatiempo' in user)) user.pasatiempo = 'No definido'
            if (!('genero' in user)) user.genero = 'No definido'
            if (!('description' in user)) user.description = 'Sin descripción'
            
            // --- MATRIMONIO ---
            if (!('marry' in user)) user.marry = '' // JID de la pareja
            if (!('pareja' in user)) user.pareja = 'Nadie'
            if (!('estadoCivil' in user)) user.estadoCivil = 'Soltero(a)'

            // --- SEGURIDAD ---
            if (!isNumber(user.warn)) user.warn = 0
            if (!('premium' in user)) user.premium = false
            if (typeof user.premium !== 'boolean') user.premium = false
            if (user.premium && user.premiumUntil !== undefined && user.premiumUntil !== null) {
                const premiumUntil = Number(user.premiumUntil)
                if (!Number.isFinite(premiumUntil) || premiumUntil <= Date.now()) {
                    user.premium = false
                    delete user.premiumUntil
                }
            }
            if (!('banned' in user)) user.banned = false
            if (!('role' in user)) user.role = 'Novato'
            if (!('name' in user)) user.name = m.pushName || 'Usuario'
            
        } else {
            // REGISTRO INICIAL COMPLETO
            global.db.users[m.sender] = {
                exp: 0,
                level: 0,
                limit: 15,
                money: 0,
                lastwork: 0,
                lastDaily: 0,
                lastRw: 0,
                inventory: {},
                economyOrder: '',
                claimedCharacters: [],
                comandos: 0,
                afk: -1,
                afkReason: '',
                registered: false,
                birth: 'No definido',
                pasatiempo: 'No definido',
                genero: 'No definido',
                description: 'Sin descripción',
                marry: '',
                pareja: 'Nadie',
                estadoCivil: 'Soltero(a)',
                warn: 0,
                premium: false,
                banned: false,
                role: 'Novato',
                name: m.pushName || 'Usuario'
            }
        }

        // --- REGISTRO DE CHAT (GRUPOS) ---
        if (m.isGroup) {
            let chat = global.db.chats[m.chat]
            if (!isRecord(chat)) global.db.chats[m.chat] = {}
            chat = global.db.chats[m.chat]
            if (chat) {
                if (!('welcome' in chat)) chat.welcome = true
                if (!('goodbye' in chat)) chat.goodbye = true
                if (!('antiLink' in chat)) chat.antiLink = false
                if (!('antiSpam' in chat)) chat.antiSpam = false
                if (!('antiSubBots' in chat)) chat.antiSubBots = false
                if (!('antiFake' in chat)) chat.antiFake = false
                if (!('antiFakePrefixes' in chat) || !Array.isArray(chat.antiFakePrefixes)) chat.antiFakePrefixes = []
                if (!('antiDelete' in chat)) chat.antiDelete = true
                if (!('antiViewOnce' in chat)) chat.antiViewOnce = false
                if (!('isBanned' in chat)) chat.isBanned = false
                if (!('nsfw' in chat)) chat.nsfw = false
            } else {
                global.db.chats[m.chat] = {
                    welcome: true,
                    goodbye: true,
                    antiLink: false,
                    antiSpam: false,
                    antiSubBots: false,
                    antiFake: false,
                    antiFakePrefixes: [],
                    antiDelete: true,
                    antiViewOnce: false,
                    isBanned: false,
                    nsfw: false
                }
            }
        }
    } catch (e) {
        console.error('⚠️ [ERROR LOAD DB]:', e)
    }
}

export { initDB, loadDatabase, xpRange }
