const handler = async (m, { text }) => {
    const query = String(text || '').trim()
    if (!query) return m.reply('Escribe el nombre del anime. Ejemplo: `.infoanime Fullmetal Alchemist`')
    if (query.length > 100) return m.reply('La búsqueda no puede superar los 100 caracteres.')

    try {
        const url = new URL('https://api.jikan.moe/v4/anime')
        url.searchParams.set('q', query)
        url.searchParams.set('limit', '5')
        url.searchParams.set('order_by', 'score')
        url.searchParams.set('sort', 'desc')
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) })

        if (response.status === 429) {
            return m.reply('El servicio de anime está ocupado. Espera un momento e inténtalo otra vez.')
        }
        if (!response.ok) throw new Error(`Jikan respondió HTTP ${response.status}.`)

        const result = await response.json()
        const animeList = Array.isArray(result.data) ? result.data : []
        if (!animeList.length) return m.reply('No encontré animes con ese nombre.')

        const entries = animeList.map((anime, index) => {
            const title = anime.title_english || anime.title || 'Sin título'
            const year = anime.year || anime.aired?.from?.slice(0, 4) || 'Desconocido'
            const synopsis = String(anime.synopsis || 'Sin sinopsis disponible.')
                .replace(/\s+/g, ' ')
                .slice(0, 260)
            return `${index + 1}. *${title}* (${year})\n` +
                `⭐ ${anime.score ?? 'Sin puntuación'} · ${anime.episodes ?? '?'} episodios · ${anime.status || 'Estado desconocido'}\n` +
                `${synopsis}\n${anime.url || ''}`
        })
        return m.reply(`📺 *Información de anime*\n\n${entries.join('\n\n')}`)
    } catch (error) {
        console.error('[INFOANIME] No se pudo buscar anime:', error.message)
        return m.reply('No pude consultar el servicio de anime. Inténtalo de nuevo más tarde.')
    }
}

handler.help = ['infoanime <nombre>', 'animeinfo <nombre>']
handler.tags = ['tools']
handler.command = ['infoanime', 'animeinfo']

export default handler
