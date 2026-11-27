const { Client, GatewayIntentBits, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { mkdir, readFile, writeFile, rename } = require('node:fs/promises');
const { createServer } = require('node:http');
const { createHmac, timingSafeEqual } = require('node:crypto');

const guildId = process.env.DISCORD_GUILD_ID;
const channelId = process.env.DISCORD_REVIEW_CHANNEL_ID;
const expiry = 6 * 3600 * 1000;
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const busy = new Set();
let token, ownerId, reviewChannel;

const sign = value => createHmac('sha256', token).update('sparta-review:' + value).digest('base64url').slice(0, 22);
const filename = id => '/app/reviews/button-' + id + '.json';
async function save(id, record) {
  await writeFile(filename(id) + '.tmp', JSON.stringify(record), {mode: 0o600});
  await rename(filename(id) + '.tmp', filename(id));
}
async function load(id) {
  try { return JSON.parse(await readFile(filename(id), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
function buttons(id) {
  return [{type: 1, components: ['Approve','Reject'].map((label, i) => {
    const value = label.toLowerCase() + ':' + id;
    return {type: 2, style: i ? 4 : 3, label, custom_id: value + ':' + sign(value)};
  })}];
}
async function register({ messageId, resumeUrl }) {
  if (!/^\d{16,22}$/.test(messageId)) throw new Error('Invalid Discord message ID');
  const target = new URL(resumeUrl);
  if (target.origin !== 'http://localhost:5679' || !/^\/webhook-waiting\/\d+$/.test(target.pathname) || target.username || target.password) throw new Error('Invalid local callback');
  const message = await reviewChannel.messages.fetch(messageId);
  if (message.author.id !== client.user.id) throw new Error('Only this bot can submit drafts');
  const record = await load(messageId);
  if (record?.decision) return;
  await save(messageId, { path: target.pathname + target.search, created: record?.created || Date.now() });
  await message.edit({components:buttons(messageId)});
}

client.on('interactionCreate', async interaction => {
  if (!interaction.isButton() || interaction.guildId !== guildId || interaction.channelId !== channelId) return;
  const match = /^(approve|reject):(\d{16,22}):([A-Za-z0-9_-]{22})$/.exec(interaction.customId);
  if (!match) return;
  const [, action, id, signature] = match;
  const reply = message => ({content: message, flags: MessageFlags.Ephemeral});
  try {
    const isEditor = interaction.user.id === ownerId || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
    if (!isEditor || interaction.message.id !== id ||
        !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(action + ':' + id)))) {
      await interaction.reply(reply('Only a server administrator can decide on this draft.'));
      return;
    }
    if (busy.has(id)) { await interaction.reply(reply('This decision is already processing.')); return; }
    busy.add(id);
    try {
      await interaction.deferUpdate();
      const record = await load(id);
      if (!record || record.decision || Date.now() - record.created >= expiry) {
        await interaction.editReply({components:[]});
        await interaction.followUp(reply('This review is closed.'));
        return;
      }
      const response = await fetch('http://n8n:5678' + record.path, {
        method: 'POST', redirect:'error', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({approved:action === 'approve', messageId:id}),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('n8n returned ' + response.status);
      await save(id, {created:record.created, decision:action});
      await interaction.editReply({components:[]});
      await interaction.followUp(reply(action === 'approve' ? 'Approval received. Publishing through n8n.' : 'Rejected. n8n will look for another story for this edition.'));
    } finally { busy.delete(id); }
  } catch (error) {
    console.error('Review interaction:', error.message);
    if (interaction.deferred) await interaction.followUp(reply('n8n could not confirm this decision. Please check the review before retrying.')).catch(()=>{});
  }
});
async function main() {
  await mkdir('/app/reviews', {recursive:true});
  token = (await readFile('/run/secrets/discord_bot_token','utf8')).trim();
  await client.login(token);
  if (!client.isReady()) await new Promise(resolve => client.once('clientReady',resolve));
  ownerId = (await client.guilds.fetch(guildId)).ownerId;
  reviewChannel = await client.channels.fetch(channelId);
  createServer(async (req,res) => {
    const finish = (status, obj) => { res.writeHead(status,{'Content-Type':'application/json'}); res.end(JSON.stringify(obj)); };
    if (req.method === 'GET' && req.url === '/health') return finish(200,{ready:client.isReady()});
    if (req.method !== 'POST' || req.url !== '/buttons') return finish(404,{error:'Unknown endpoint'});
    try {
      let body = '';
      for await (const part of req) { body += part; if (body.length > 2048) throw new Error('Request too large'); }
      await register(JSON.parse(body));
      finish(200,{ready:true});
    } catch(error) { console.error('Register buttons:',error.message); finish(422,{error:error.message}); }
  }).listen(8787,'0.0.0.0',()=>console.log('Discord in-chat review listener ready.'));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
