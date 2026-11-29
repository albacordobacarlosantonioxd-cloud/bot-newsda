import { default as makeWASocket, useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys'
import fs from 'fs'
import path from 'path'
import pino from 'pino'
import { createQr } from '../../core/qr.js'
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
import { getMessagePhoneJid, getTargetPhoneJid, normalizeUserJid } from '../../core/user-jid.js'

if (!(global.conns instanceof Map)) global.conns = new Map()
if (!(global.jndidb_qr instanceof Set)) global.jndidb_qr = new Set()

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
        console.error('[PREMIUM QR] No se pudo liberar la reserva del token:', error)
    }
}

const handler = async (m, { conn, command, text, user, db }) => {
    const premiumRequest = command === 'qrprem'
    const token = premiumRequest ? String(text || '').trim().split(/\s+/)[0] : ''
    if (premiumRequest && m.isGroup) return m.reply('Por seguridad, canjea el token premium en un chat privado.')
    if (premiumRequest && !token) return m.reply('Uso: `.qrprem <token>`')

    const rawWho = m.mentionedJid?.[0]
        ? getTargetPhoneJid(m)
        : m.fromMe ? normalizeUserJid(conn.user?.jid) : getMessagePhoneJid(m) || normalizeUserJid(m.sender)
    const jid = normalizeUserJid(rawWho)
    if (!jid.endsWith('@s.whatsapp.net')) {
        return m.reply('No pude obtener tu número de WhatsApp. Usa `.code premium <token>` para ingresarlo manualmente.')
    }

    const idUsuario = jid.split('@')[0]
    if (!/^\d{7,15}$/.test(idUsuario)) return m.reply('No pude identificar un número telefónico válido para crear el subbot.')
    const rutaSesion = path.join(process.cwd(), 'CharlySesiones', `clon_${idUsuario}`)

    if (global.conns.has(idUsuario)) return m.reply('🤖 *Ya tienes un clon activo en este momento.*')
    if (global.jndidb_code?.has(idUsuario)) return m.reply('⏳ *Ya hay un proceso de subbot activo para esa cuenta. Espera...*')
    if (global.jndidb_qr.has(idUsuario)) return m.reply('⏳ *Ya hay un proceso activo para ti. Espera...*')
    if (premiumRequest && getPremiumStatus(user).permanent) {
        return m.reply('Tu cuenta ya tiene premium permanente; no necesitas canjear otro token.')
    }

    let reservation = false
    if (premiumRequest) {
        const result = reservePremiumToken(token, m.sender, db)
        if (!result.ok) return m.reply(getTokenError(result.reason))
        reservation = true
        try {
            saveDatabase()
        } catch (error) {
            releasePremiumToken(token, m.sender, db)
            console.error('[PREMIUM QR] No se pudo reservar el token:', error)
            return m.reply('No pude guardar la reserva del token; no se inició el subbot.')
        }
    }

    global.jndidb_qr.add(idUsuario)
    let sock
    let premiumCommitted = false
    const commitPremium = async () => {
        if (!premiumRequest || premiumCommitted) return
        const previousPremium = {
            hadPremium: Object.hasOwn(user, 'premium'),
            premium: user.premium,
            hadPremiumUntil: Object.hasOwn(user, 'premiumUntil'),
            premiumUntil: user.premiumUntil
        }
        const result = commitPremiumToken(token, m.sender, user, db)
        try {
            saveDatabase()
        } catch (error) {
            rollbackPremiumToken(token, m.sender, user, previousPremium, db)
            throw error
        }
        reservation = false
        premiumCommitted = true
        try {
            await m.reply(`✅ Token canjeado: premium por ${formatPremiumDuration(result.durationMs)}, hasta ${new Date(result.premiumUntil).toLocaleString('es-MX')}.`)
        } catch (error) {
            console.error('[PREMIUM QR] No se pudo confirmar el canje por WhatsApp:', error)
        }
    }

    try {
        await m.react('🔥')
        await m.reply('⏳ *Generando código QR aislado... Espera un momento.*')
        fs.mkdirSync(rutaSesion, { recursive: true })
        const { state, saveCreds } = await useMultiFileAuthState(rutaSesion)

        sock = makeWASocket({
            auth: state,
            printQRInTerminal: false,
            logger: pino({ level: 'silent' }),
            browser: ['ZorinOS', 'Chrome', `100.0.${idUsuario}`],
            syncFullHistory: false,
            markOnlineOnConnect: true
        })

        sock.ev.on('connection.update', async update => {
            const { qr, connection, lastDisconnect } = update

            if (qr) {
                const rutaQR = path.join(rutaSesion, 'clon_qr.png')
                try {
                    const terminalQr = await createQr(qr, rutaQR)
                    console.log(`[Clon ${idUsuario}] QR de vinculación:\n${terminalQr}`)
                    await conn.sendMessage(m.chat, {
                        image: fs.readFileSync(rutaQR),
                        caption: '📸 *Escanea este código QR para vincular tu subbot.*\n\n⏱️ El QR expira en aproximadamente 45 segundos.'
                    }, { quoted: m })
                    await commitPremium()
                } catch (error) {
                    console.error(`[SUBBOT ${idUsuario}] No se pudo enviar el QR:`, error)
                    await releasePremiumReservation(token, m.sender, db)
                    reservation = false
                    await m.reply('⚠️ No se pudo enviar el QR. Si usaste un token premium, la reserva se liberó.')
                    sock.end(error instanceof Error ? error : new Error(String(error)))
                } finally {
                    try {
                        fs.rmSync(rutaQR, { force: true })
                    } catch (error) {
                        console.error(`[SUBBOT ${idUsuario}] No se pudo retirar el QR temporal:`, error)
                    }
                }
            }

            if (connection === 'open') {
                global.conns.set(idUsuario, sock)
                global.jndidb_qr.delete(idUsuario)
                try {
                    await commitPremium()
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
                global.conns.delete(idUsuario)
                global.jndidb_qr.delete(idUsuario)
                if (reservation) {
                    reservation = false
                    await releasePremiumReservation(token, m.sender, db)
                }

                if ([DisconnectReason.loggedOut, 401, 405].includes(reason)) {
                    try {
                        fs.rmSync(rutaSesion, { recursive: true, force: true })
                    } catch (error) {
                        console.error(`[SUBBOT ${idUsuario}] No se pudo retirar la sesión cerrada:`, error)
                    }
                    if (reason === 405 && !premiumRequest) {
                        console.log(`[Clon ${idUsuario}] Forzando reinicio limpio por código 405.`)
                        await handler(m, { conn, command: 'qr', text: '', user, db })
                    } else if (reason === 405) {
                        await m.reply('⚠️ El QR expiró. Vuelve a usar `.qrprem <token>`; el token no se consumió.')
                    } else {
                        await m.reply('❌ *Sesión del clon cerrada por seguridad o expiración.*')
                    }
                } else if ([408, 503].includes(reason) && premiumRequest && !premiumCommitted) {
                    await m.reply('⏱️ El QR expiró antes de completar la conexión. El token sigue disponible.')
                }
            }
        })

        sock.ev.on('creds.update', saveCreds)
        sock.ev.on('messages.upsert', async chatUpdate => {
            try {
                if (chatUpdate.type !== 'notify' || typeof global.charlyHandler !== 'function') return
                for (const rawMessage of chatUpdate.messages || []) {
                    if (!rawMessage?.message || rawMessage.key?.fromMe) continue
                    const cloneMessage = await smsg(sock, rawMessage)
                    loadDatabase(cloneMessage)
                    await global.charlyHandler(sock, cloneMessage, chatUpdate)
                }
            } catch (error) {
                console.error(`[SUBBOT ${idUsuario}] Error al procesar mensaje:`, error)
            }
        })
    } catch (error) {
        console.error(`[SUBBOT ${idUsuario}] No se pudo iniciar el proceso QR:`, error)
        global.jndidb_qr.delete(idUsuario)
        if (reservation) {
            reservation = false
            await releasePremiumReservation(token, m.sender, db)
        }
        if (sock) sock.end(error instanceof Error ? error : new Error(String(error)))
        return m.reply('⚠️ *Error al levantar el proceso.* Si usaste un token premium, la reserva se liberó.')
    }
}

handler.help = ['qr', 'qrprem <token>']
handler.tags = ['tools']
handler.command = ['qr', 'qrprem']

export default handler
