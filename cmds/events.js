import fetch from 'node-fetch';
import chalk from 'chalk';

export default async (client) => {
    client.ev.on('group-participants.update', async (anu) => {
        try {
            const chatSettings = global.db?.chats?.[anu.id] || {}
            if (anu.action === 'add' && chatSettings.antiFake && Array.isArray(chatSettings.antiFakePrefixes) && chatSettings.antiFakePrefixes.length) {
                for (const jid of anu.participants) {
                    const number = jid.split('@')[0].replace(/\D/g, '')
                    const allowed = chatSettings.antiFakePrefixes.some(prefix => number.startsWith(prefix))
                    if (!allowed) {
                        await client.sendMessage(anu.id, {
                            text: `🛡️ @${jid.split('@')[0]} tiene un prefijo telefónico fuera de la lista permitida. Revísalo manualmente; no se expulsó a nadie.`,
                            mentions: [jid]
                        })
                    }
                }
            }

            const setting = anu.action === 'add'
                ? 'welcome'
                : ['remove', 'leave'].includes(anu.action) ? 'goodbye' : null
            if (!setting || chatSettings[setting] === false) return

            const metadata = await client.groupMetadata(anu.id).catch(() => null);
            if (!metadata) return;

            const memberCount = metadata.participants.length;

            for (const p of anu.participants) {
                const jid = p;
                const phone = jid.split('@')[0];

                const pp = await client.profilePictureUrl(jid, 'image').catch(() => 'https://cdn.yuki-wabot.my.id/files/2PVh.jpeg');

                if (anu.action === 'add') {
                    const caption = `╭┈──̇─̇─̇────̇─̇─̇──◯◝
┊「 *Bienvenido (⁠ ⁠ꈍ⁠ᴗ⁠ꈍ⁠)* 」
┊︶︶︶︶︶︶︶︶︶︶︶
┊  *Nombre ›* @${phone}
┊  *Grupo ›* ${metadata.subject}
┊┈─────̇─̇─̇─────◯◝
┊➤ *Usa /menu para ver los comandos.*
┊➤ *Ahora somos ${memberCount} miembros.*
┊ ︿︿︿︿︿︿︿︿︿︿︿
╰─────────────────╯`;
                    await client.sendMessage(anu.id, { image: { url: pp }, caption, mentions: [jid] });
                }

                if (anu.action === 'remove' || anu.action === 'leave') {
                    const caption = `╭┈──̇─̇─̇────̇─̇─̇──◯◝
┊「 *Hasta pronto (⁠╥⁠﹏⁠╥⁠)* 」
┊︶︶︶︶︶︶︶︶︶︶︶
┊  *Nombre ›* @${phone}
┊  *Grupo ›* ${metadata.subject}
┊┈─────̇─̇─̇─────◯◝
┊➤ *Ojalá que vuelva pronto.*
┊➤ *Ahora somos ${memberCount} miembros.*
┊ ︿︿︿︿︿︿︿︿︿︿︿
╰─────────────────╯`;
                    await client.sendMessage(anu.id, { image: { url: pp }, caption, mentions: [jid] });
                }
            }
        } catch (err) {
            console.log(chalk.gray(`[ EVENT ERROR ] → ${err.message}`));
        }
    });

    client.ev.on('messages.upsert', async ({ messages }) => {
        const m = messages[0];
        if (!m.messageStubType) return;
        
        const id = m.key.remoteJid;
        const actor = m.key?.participant || m.participant || id;
        const phone = actor.split('@')[0];

        // Mapeo de tipos de mensajes de sistema
        const stubTypes = {
            21: `cambió el nombre del grupo a: *${m.messageStubParameters?.[0]}*`,
            22: `cambió el icono del grupo.`,
            23: `restableció el enlace del grupo.`,
            24: `cambió la descripción del grupo.`,
            25: `cambió los ajustes del grupo (edición de info).`,
            26: `cerró/abrió el chat del grupo.`
        };

        if (stubTypes[m.messageStubType]) {
            await client.sendMessage(id, { 
                text: `「✎」 @${phone} ${stubTypes[m.messageStubType]}`, 
                mentions: [actor] 
            });
        }
    });
};
