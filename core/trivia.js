import { addExperience } from './system/initdb.js'

const ROUND_DURATION = 60_000
const REWARD = 200
const rounds = new Map()
const questions = [
    { question: '¿Cuál es el planeta más grande del sistema solar?', answer: 'jupiter', aliases: ['jupiter'] },
    { question: '¿Cuántos lados tiene un hexágono?', answer: 'seis', aliases: ['6', 'seis'] },
    { question: '¿Qué gas absorben principalmente las plantas?', answer: 'dioxido de carbono', aliases: ['co2', 'dioxido de carbono'] },
    { question: '¿Cuál es la capital de Japón?', answer: 'tokio', aliases: ['tokio'] },
    { question: '¿Cuánto es 9 × 7?', answer: '63', aliases: ['63', 'sesenta y tres'] },
    { question: '¿Qué océano está entre África y Australia?', answer: 'indico', aliases: ['indico'] },
    { question: '¿En qué continente está Perú?', answer: 'america del sur', aliases: ['america del sur', 'sudamerica'] },
    { question: '¿Cuál es el resultado de la raíz cuadrada de 81?', answer: '9', aliases: ['9', 'nueve'] },
    { question: '¿Qué instrumento mide la temperatura?', answer: 'termometro', aliases: ['termometro'] },
    { question: '¿Qué estrella está en el centro de nuestro sistema solar?', answer: 'sol', aliases: ['sol'] },
    { question: '¿Cuántos minutos tiene una hora?', answer: '60', aliases: ['60', 'sesenta'] },
    { question: '¿Cuál es el metal cuyo símbolo químico es Fe?', answer: 'hierro', aliases: ['hierro'] },
    { question: '¿Qué animal es conocido como el rey de la selva?', answer: 'leon', aliases: ['leon'] },
    { question: '¿Cuál es el idioma oficial de Brasil?', answer: 'portugues', aliases: ['portugues'] },
    { question: '¿Cuántos colores tiene el arcoíris tradicional?', answer: 'siete', aliases: ['7', 'siete'] }
]

function normalizeAnswer(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
}

export async function startTrivia(sock, message, { random = Math.random, now = Date.now() } = {}) {
    const activeRound = rounds.get(message.chat)
    if (activeRound && activeRound.expiresAt > now) {
        return message.reply('Ya hay una trivia activa en este chat. ¡Responde antes de que termine!')
    }

    const question = questions[Math.floor(random() * questions.length)]
    rounds.set(message.chat, { ...question, expiresAt: now + ROUND_DURATION })
    if (rounds.size > 1000) rounds.delete(rounds.keys().next().value)
    return sock.sendMessage(message.chat, {
        text: `🧠 *TRIVIA*\n${question.question}\n\nTienes 60 segundos. Premio: *${REWARD} coronas y 30 XP*.`
    }, { quoted: message })
}

export async function processTriviaAnswer(sock, message, db = global.db, { now = Date.now() } = {}) {
    if (!message || message.fromMe || !message.chat || !message.sender || !message.text) return false
    const round = rounds.get(message.chat)
    if (!round) return false
    if (round.expiresAt <= now) {
        rounds.delete(message.chat)
        return false
    }

    const prefixes = global.prefixes || ['.', '/', ',', '#']
    if (prefixes.some(prefix => String(message.text).trim().startsWith(prefix))) return false
    const answer = normalizeAnswer(message.text)
    if (!round.aliases.some(alias => normalizeAnswer(alias) === answer)) return false

    rounds.delete(message.chat)
    if (!db.users || typeof db.users !== 'object') db.users = {}
    const user = db.users[message.sender] || (db.users[message.sender] = {})
    const balance = Number(user.money)
    user.money = (Number.isSafeInteger(balance) && balance >= 0 ? balance : 0) + REWARD
    addExperience(user, 30)
    await sock.sendMessage(message.chat, {
        text: `🎉 @${message.sender.split('@')[0]} respondió correctamente y ganó *${REWARD} coronas* y *30 XP*.`,
        mentions: [message.sender]
    }, { quoted: message })
    return true
}

export function resetTriviaState() {
    rounds.clear()
}

export const TRIVIA_REWARD = REWARD
export const TRIVIA_ROUND_DURATION = ROUND_DURATION
