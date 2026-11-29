const handler = async (m, { text }) => {
    const query = String(text || '').trim()
    if (!query) return m.reply('Escribe qué repositorio quieres buscar. Ejemplo: `.githubsearch whatsapp bot`')
    if (query.length > 100) return m.reply('La búsqueda no puede superar los 100 caracteres.')

    try {
        const url = new URL('https://api.github.com/search/repositories')
        url.searchParams.set('q', query)
        url.searchParams.set('sort', 'stars')
        url.searchParams.set('order', 'desc')
        url.searchParams.set('per_page', '5')
        const response = await fetch(url, {
            headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'CharlyBot'
            },
            signal: AbortSignal.timeout(15000)
        })

        if (response.status === 403 || response.status === 429) {
            return m.reply('GitHub limitó temporalmente las búsquedas. Inténtalo más tarde.')
        }
        if (!response.ok) throw new Error(`GitHub respondió HTTP ${response.status}.`)

        const result = await response.json()
        const repositories = Array.isArray(result.items) ? result.items : []
        if (!repositories.length) return m.reply('No encontré repositorios con esa búsqueda.')

        const entries = repositories.map((repo, index) => {
            const description = String(repo.description || 'Sin descripción').replace(/\s+/g, ' ').slice(0, 180)
            return `${index + 1}. *${repo.full_name || repo.name || 'Repositorio'}*\n` +
                `⭐ ${Number(repo.stargazers_count || 0).toLocaleString()} · ${repo.language || 'Sin lenguaje'}\n` +
                `${description}\n${repo.html_url || ''}`
        })
        return m.reply(`🔎 *Repositorios de GitHub*\n\n${entries.join('\n\n')}`)
    } catch (error) {
        console.error('[GITHUBSEARCH] No se pudo buscar repositorios:', error.message)
        return m.reply('No pude completar la búsqueda en GitHub. Inténtalo de nuevo más tarde.')
    }
}

handler.help = ['githubsearch <búsqueda>', 'ghsearch <búsqueda>']
handler.tags = ['tools']
handler.command = ['githubsearch', 'ghsearch']

export default handler
