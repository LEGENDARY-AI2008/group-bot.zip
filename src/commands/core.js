import { groupCommands } from './group.js';
import { moderationCommands } from './moderation.js';
import { protectionCommands } from './protection.js';
import { groupExtraCommands } from './groupextra.js';
import { botCommands } from './bot.js';
import { funCommands } from './fun.js';
import { mediaCommands } from './media.js';
import { deviceCommands } from './device.js';
import { BOT_NAME, MASTER_NAME, MASTER_NUMBERS, PREFIX, card } from '../style.js';
import { getMenuImage } from '../db.js';

const list = (set) => Object.keys(set).sort().map((c) => `${PREFIX}${c}`).join('\n');

export const coreCommands = {
  ping: {
    async run(ctx) {
      const up = Math.floor(process.uptime());
      const mins = Math.floor(up / 60);
      return ctx.reply(card('Pong', [`⚡ Online · uptime ${mins >= 1 ? mins + 'm' : up + 's'}`]));
    },
  },

  owner: {
    async run(ctx) {
      const lines = [`👑 Master: *${MASTER_NAME}*`];
      MASTER_NUMBERS.forEach((n) => lines.push(`wa.me/${n}`));
      return ctx.reply(card('My master', lines));
    },
  },

  menu: {
    async run(ctx) {
      const text = card(`${BOT_NAME} menu`, [
          `Prefix: *${PREFIX}*`,
          '',
          '👥 *Group control*',
          list(groupCommands),
          '',
          '⚔️ *Moderation*',
          list(moderationCommands),
          '',
          '🛡️ *Protection*',
          list(protectionCommands),
          '',
          '🧰 *Group tools*',
          list(groupExtraCommands),
          '',
          '⚡ *Bot control*',
          list(botCommands),
          '',
          '🎭 *Fun*',
          list(funCommands),
          '',
          '🧩 *Utility*',
          list({ ...mediaCommands, ...deviceCommands }),
          '',
          '⚡ *Basics*',
          `${PREFIX}menu  ${PREFIX}ping  ${PREFIX}owner`,
      ]);
      const image = await getMenuImage(ctx.bot);
      if (image) return ctx.sock.sendMessage(ctx.jid, { image, caption: text }, { quoted: ctx.msg });
      return ctx.reply(text);
    },
  },
};
