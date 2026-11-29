import { default as makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } from '@whiskeysockets/baileys'
import fs from 'fs'
import path from 'path'
import pino from 'pino'
import { smsg } from '../../core/message.js'
import { loadDatabase, saveDatabase } from '../../core/system/initdb.js'
import {
    commitPremiumToken,
    formatPremiumDuration,
    getPremiumStatus,
    releasePremiumToken,
    reservePremiumToken,
    rollbackPremiumToken
} from '../../core/premium.js'
import { getMessagePhoneJid, getTargetPhoneJid } from '../../core/user-jid.js'

const PREMIUM_PHONE_REQUEST_TTL_MS = 5 * 60 * 1000

if (!(global.conns instanceof Map)) global.conns = new Map()
if (!(global.jndidb_code instanceof Set)) global.jndidb_code = new Set()
if (!(global.pendingPremiumPhoneRequests instanceof Map)) global.pendingPremiumPhoneRequests = new Map()

function getPhoneJid(value) {
    const rawNumber = String(value || '').trim()
    if (!/^\+?[\d\s()-]+$/.test(rawNumber)) return ''
    const digits = rawNumber.replace(/\D/g, '')
    return /^\d{7,15}$/.test(digits) ? `${digits}@s.whatsapp.net` : ''
}

export function formatPairingCode(pairingCode) {
    const code = String(pairingCode || '')
    return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code
}

function getTokenError(reason) {
    const messages = {
        invalid: 'El token premium no existe.',
        used: 'Ese token ya fue canjeado.',
        revoked: 'Ese token fue revocado.',
        busy: 'Ese token se está canjeando en este momento. Inténtalo de nuevo.'
    }
    return messages[reason] || 'No se pudo validar el token premium.'
}

async function releasePremiumReservation(token, claimant, db) {
    if (!releasePremiumToken(token, claimant, db)) return
    try {
        saveDatabase()
    } catch (error) {
        console.error('[PREMIUM] No se pudo liberar la reserva del token:', error)
    }
}

async function startSubbot(m, { conn, user, db }, { jid, premiumToken = '', claimant = m.sender }) {
    const idUsuario = jid.split('@')[0]
    if (!/^\d{7,15}$/.test(idUsuario)) return m.reply('No pude identificar un número telefónico válido para crear el subbot.')
    const sessionPath = path.join(process.cwd(), 'CharlySesiones', `clon_${idUsuario}`)

    if (global.conns.has(idUsuario)) {
        if (premiumToken) await releasePremiumReservation(premiumToken, claimant, db)
        return m.reply('🤖 *Ya tienes un clon activo en este momento.*')
    }
    if (global.jndidb_code.has(idUsuario)) {
        if (premiumToken) await releasePremiumReservation(premiumToken, claimant, db)
        return m.reply('⏳ *Ya se está generando un código para ti. Espera...*')
    }
    if (global.jndidb_qr?.has(idUsuario)) {
        if (premiumToken) await releasePremiumReservation(premiumToken, claimant, db)
        return m.reply('⏳ *Ya hay un proceso de subbot activo para esa cuenta. Espera...*')
    }

    global.jndidb_code.add(idUsuario)
    let reservation = Boolean(premiumToken)
    let pairingCodeSent = false
    let premiumCommitted = false
    let sock

    const commitPremium = () => {
        if (!premiumToken || premiumCommitted) return null
        const previousPremium = {
            hadPremium: Object.hasOwn(user, 'premium'),
            premium: user.premium,
            hadPremiumUntil: Object.hasOwn(user, 'premiumUntil'),
            premiumUntil: user.premiumUntil
        }
        const result = commitPremiumToken(premiumToken, claimant, user, db)
        try {
            saveDatabase()
        } catch (error) {
            rollbackPremiumToken(premiumToken, claimant, user, previousPremium, db)
            throw error
        }
        reservation = false
        premiumCommitted = true
        return result
    }

    try {
        await m.react('🔥')
        await m.reply('⏳ *Abriendo canal seguro... Te llegará el código al privado en unos segundos.*')
        fs.mkdirSync(sessionPath, { recursive: true })

        const { state, saveCreds } = await useMultiFileAuthState(sessionPath)
        sock = makeWASocket({
            auth: state,
            printQRInTerminal: false,
            logger: pino({ level: 'silent' }),
            browser: Browsers.macOS('Chrome'),
            syncFullHistory: false,
            markOnlineOnConnect: true
        })

        sock.ev.on('connection.update', async update => {
            const { connection, lastDisconnect } = update
            if (connection === 'open') {
                global.conns.set(idUsuario, sock)
                global.jndidb_code.delete(idUsuario)
                try {
                    const result = commitPremium()
                    if (result) {
                        await m.reply(`✅ Token canjeado: el subbot tendrá premium por ${formatPremiumDuration(result.durationMs)}, hasta ${new Date(result.premiumUntil).toLocaleString('es-MX')}.`)
                    }
                    await conn.sendMessage(m.chat, {
                        text: `✅ *¡Bot Clon activado!* @${idUsuario} ya está corriendo.`,
                        mentions: [jid]
                    })
                } catch (error) {
                    console.error(`[SUBBOT ${idUsuario}] No se pudo confirmar la conexión:`, error)
                    sock.end(error instanceof Error ? error : new Error(String(error)))
                }
            }
            if (connection === 'close') {
                const reason = lastDisconnect?.error?.output?.statusCode
                global.jndidb_code.delete(idUsuario)
                global.conns.delete(idUsuario)
                if (reservation) {
                    reservation = false
                    await releasePremiumReservation(premiumToken, claimant, db)
                }
                if ([DisconnectReason.loggedOut, 401, 405].includes(reason)) {
                    try {
                        fs.rmSync(sessionPath, { recursive: true, force: true })
                    } catch (error) {
                        console.error(`[SUBBOT ${idUsuario}] No se pudo retirar la sesión cerrada:`, error)
                    }
                }
            }
        })

        sock.ev.on('creds.update', saveCreds)
        sock.ev.on('messages.upsert', async chatUpdate => {
            if (chatUpdate.type !== 'notify' || typeof global.charlyHandler !== 'function') return
            for (const rawMessage of chatUpdate.messages || []) {
                if (!rawMessage?.message || rawMessage.key?.fromMe) continue
                try {
                    const cloneMessage = await smsg(sock, rawMessage)
                    loadDatabase(cloneMessage)
                    await global.charlyHandler(sock, cloneMessage, chatUpdate)
                } catch (error) {
                    console.error(`[SUBBOT ${idUsuario}] Error al procesar mensaje:`, error)
                }
            }
        })

        if (!sock.authState.creds.registered) {
            await new Promise(resolve => setTimeout(resolve, 2000))
            const pairingCode = await sock.requestPairingCode(idUsuario)
            const formattedPairingCode = formatPairingCode(pairingCode)
            const infoCode = [
                '┏━━━━━━━━━━━━━━━━┓',
                '┃    🤖 *CÓDIGO DE BOT* ┃',
                '┗━━━━━━━━━━━━━━━━┛',
                '',
                `🔑 *Tu código de vinculación:* \`\`\`${formattedPairingCode}\`\`\``,
                '',
                '📌 *Instrucciones:*',
                '1. Entra a Dispositivos vinculados.',
                '2. Elige "Vincular con número de teléfono".',
                '3. Escribe este código de 8 caracteres; no uses el token CHARLY.'
            ].join('\n')

            await conn.sendMessage(m.isGroup ? jid : m.chat, { text: infoCode }, { quoted: m })
            pairingCodeSent = true

            const result = commitPremium()
            if (result) {
                try {
                    await m.reply(`✅ Token canjeado: premium por ${formatPremiumDuration(result.durationMs)}, hasta ${new Date(result.premiumUntil).toLocaleString('es-MX')}.`)
                } catch (error) {
                    console.error('[PREMIUM] El token se canjeó, pero no se pudo confirmar por WhatsApp:', error)
                }
            }
        }
    } catch (error) {
        if (sock) {
            try {
                sock.end(error instanceof Error ? error : new Error(String(error)))
            } catch (closeError) {
                console.error(`[SUBBOT ${idUsuario}] No se pudo cerrar el socket tras un error:`, closeError)
            }
        }
        if (reservation) {
            reservation = false
            await releasePremiumReservation(premiumToken, claimant, db)
        }
        global.jndidb_code.delete(idUsuario)
        console.error(`[SUBBOT ${idUsuario}] No se pudo iniciar:`, error)
        const failureMessage = pairingCodeSent
            ? '⚠️ Se envió el código de vinculación, pero no se pudo guardar el canje. La reserva del token se liberó; contacta al propietario.'
            : '⚠️ No se pudo iniciar el subbot. Si usaste un token premium, la reserva se liberó.'
        await m.reply(failureMessage)
    }
}

const handler = async (m, context) => {
    const { conn, text, user, db, command } = context
    const args = String(text || '').trim().split(/\s+/).filter(Boolean)

    if (command === 'cancelprem') {
        const pending = global.pendingPremiumPhoneRequests.get(m.sender)
        if (!pending || pending.chat !== m.chat) return m.reply('No tienes una solicitud premium pendiente.')
        global.pendingPremiumPhoneRequests.delete(m.sender)
        await releasePremiumReservation(pending.token, m.sender, db)
        return m.reply('✅ Solicitud de vinculación cancelada. El token sigue disponible.')
    }

    if (command === 'codepremreply') {
        const pending = global.pendingPremiumPhoneRequests.get(m.sender)
        if (!pending || pending.chat !== m.chat || m.isGroup) return
        if (Date.now() >= pending.expiresAt) {
            global.pendingPremiumPhoneRequests.delete(m.sender)
            await releasePremiumReservation(pending.token, m.sender, db)
            return m.reply('⏱️ La solicitud venció. Vuelve a iniciar con `.code premium <token>`.')
        }

        const jid = getPhoneJid(text)
        if (!jid) return m.reply('Número no válido. Envíalo con código de país, por ejemplo `5215512345678`.')
        const verifiedPhoneJid = getMessagePhoneJid(m)
        if (verifiedPhoneJid && verifiedPhoneJid !== jid) {
            return m.reply('Por seguridad, el número debe coincidir con la cuenta que escribió al bot. Inténtalo otra vez.')
        }
        global.pendingPremiumPhoneRequests.delete(m.sender)
        return startSubbot(m, context, { jid, premiumToken: pending.token, claimant: m.sender })
    }

    const premiumRequest = command === 'codeprem' || args[0]?.toLowerCase() === 'premium'
    const token = command === 'codeprem' ? args[0] : premiumRequest ? args[1] : ''

    if (premiumRequest) {
        if (m.isGroup) return m.reply('Por seguridad, canjea el token premium en un chat privado.')
        if (!token) return m.reply('Uso: `.code premium <token>` o `.codeprem <token>`')

        const pending = global.pendingPremiumPhoneRequests.get(m.sender)
        if (pending && Date.now() < pending.expiresAt) {
            return m.reply('Ya tienes una solicitud pendiente. Envía tu número con código de país o usa `.cancelprem`.')
        }
        if (pending) {
            global.pendingPremiumPhoneRequests.delete(m.sender)
            await releasePremiumReservation(pending.token, m.sender, db)
        }
        if (getPremiumStatus(user).permanent) {
            return m.reply('Tu cuenta ya tiene premium permanente; no necesitas canjear otro token.')
        }

        const reservation = reservePremiumToken(token, m.sender, db)
        if (!reservation.ok) return m.reply(getTokenError(reservation.reason))
        try {
            saveDatabase()
        } catch (error) {
            releasePremiumToken(token, m.sender, db)
            console.error('[PREMIUM] No se pudo reservar el token:', error)
            return m.reply('No pude guardar la reserva del token; no se inició el subbot.')
        }

        global.pendingPremiumPhoneRequests.set(m.sender, {
            token,
            chat: m.chat,
            expiresAt: Date.now() + PREMIUM_PHONE_REQUEST_TTL_MS
        })
        try {
            return await m.reply('📱 Envíame tu número de WhatsApp con código de país (solo números) para generar el código de vinculación. La solicitud vence en 5 minutos. Usa `.cancelprem` para cancelarla.')
        } catch (error) {
            global.pendingPremiumPhoneRequests.delete(m.sender)
            await releasePremiumReservation(token, m.sender, db)
            throw error
        }
    }

    const explicitTarget = m.mentionedJid?.[0] || args[0]
    const who = explicitTarget
        ? getTargetPhoneJid(m, text)
        : m.fromMe ? conn.user?.jid : getMessagePhoneJid(m) || m.sender
    const jid = String(who || '').replace(/:\d+@/, '@').replace(/@c\.us$/i, '@s.whatsapp.net')
    if (!jid.endsWith('@s.whatsapp.net')) {
        return m.reply('No pude obtener tu número de WhatsApp. Usa `.code premium <token>` para ingresarlo manualmente.')
    }

    return startSubbot(m, context, { jid })
}

handler.help = ['code', 'code premium <token>', 'codeprem <token>', 'cancelprem']
handler.tags = ['tools']
handler.command = ['code', 'codeprem', 'cancelprem']

export default handler
