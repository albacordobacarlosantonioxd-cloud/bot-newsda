import { addExperience } from './system/initdb.js'

const ROUND_DURATION = 60_000
const REWARD = 100
const rounds = new Map()

function createQuestion(random) {
    const operators = ['+', '-', '×']
    const operator = operators[Math.floor(random() * operators.length)]
    let left = Math.floor(random() * 20) + 1
    let right = Math.floor(random() * 20) + 1

    if (operator === '-' && right > left) [left, right] = [right, left]
    const answer = operator === '+'
        ? left + right
        : operator === '-'
            ? left - right
            : left * right

    return { question: `${left} ${operator} ${right}`, answer }
}

export async function startMathChallenge(sock, message, { random = Math.random, now = Date.now() } = {}) {
    const activeRound = rounds.get(message.chat)
    if (activeRound && activeRound.expiresAt > now) {
        return message.reply('Ya hay un reto matemático activo en este chat.')
    }

    const challenge = createQuestion(random)
    rounds.set(message.chat, { ...challenge, expiresAt: now + ROUND_DURATION })
    if (rounds.size > 1000) rounds.delete(rounds.keys().next().value)
    return sock.sendMessage(message.chat, {
        text: `🧮 *RETO MATEMÁTICO*\n¿Cuánto es *${challenge.question}*?\nResponde en el chat en menos de 60 segundos. Premio: *${REWARD} coronas y 20 XP*.`
    }, { quoted: message })
}

export async function processMathAnswer(sock, message, db = global.db, { now = Date.now() } = {}) {
    if (!message || message.fromMe || !message.chat || !message.sender || !message.text) return false
    const round = rounds.get(message.chat)
    if (!round) return false
    if (round.expiresAt <= now) {
        rounds.delete(message.chat)
        return false
    }

    const prefixes = global.prefixes || ['.', '/', ',', '#']
    if (prefixes.some(prefix => String(message.text).trim().startsWith(prefix))) return false
    if (!/^\d+$/.test(String(message.text).trim()) || Number(message.text.trim()) !== round.answer) return false

    rounds.delete(message.chat)
    if (!db || typeof db !== 'object') return false
    if (!db.users || typeof db.users !== 'object') db.users = {}
    const user = db.users[message.sender] || (db.users[message.sender] = {})
    const balance = Number(user.money)
    user.money = (Number.isSafeInteger(balance) && balance >= 0 ? balance : 0) + REWARD
    addExperience(user, 20)
    await sock.sendMessage(message.chat, {
        text: `🎉 @${message.sender.split('@')[0]} respondió correctamente y ganó *${REWARD} coronas* y *20 XP*.`,
        mentions: [message.sender]
    }, { quoted: message })
    return true
}

export function resetMathGameState() {
    rounds.clear()
}

export const MATH_REWARD = REWARD
export const MATH_ROUND_DURATION = ROUND_DURATION
