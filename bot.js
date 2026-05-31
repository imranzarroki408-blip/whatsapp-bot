const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const { spawn } = require('child_process');
const fs = require('fs');

const CONFIG = {
    MASTER_ADMIN_NUMBER: "212687711889",  // ⚠️ استبدل برقمك
    RTMP_SERVER: "rtmps://live-api-s.facebook.com:443/rtmp/"
};

let data = { users: {}, processes: {}, streamInfo: {}, streamCounter: 0, waitingFor: null };

function startStream(chatId, streamName, streamUrl, streamKey) {
    const streamId = ++data.streamCounter;
    const rtmpUrl = `${CONFIG.RTMP_SERVER}${streamKey}`;
    const cmd = ["ffmpeg", "-re", "-i", streamUrl, "-c:v", "libx264", "-preset", "veryfast", "-b:v", "1000k", "-vf", "scale=854:480", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-f", "flv", rtmpUrl];
    
    const process = spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore' });
    process.unref();
    data.processes[streamId] = process;
    data.streamInfo[streamId] = { streamId, chatId, streamName, startTime: new Date() };
    return streamId;
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const sock = makeWASocket({ auth: state, printQRInTerminal: true });
    
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            console.log('🔄 إعادة الاتصال...');
            startBot();
        }
    });
    
    sock.ev.on('creds.update', saveCreds);
    
    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;
        
        const chatId = msg.key.remoteJid;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        
        if (!data.users[chatId]) {
            data.users[chatId] = true;
            await sock.sendMessage(chatId, { text: `✨ مرحباً بك في بوت IMRAN ✨\n\n1️⃣ بدء بث\n2️⃣ إيقاف البث\n3️⃣ بثوثي\n\nأرسل رقم الخيار:` });
            return;
        }
        
        if (text === '1') {
            data.waitingFor = chatId;
            data.userState = 'name';
            await sock.sendMessage(chatId, { text: '📝 أرسل اسم البث:' });
        } else if (text === '2') {
            let count = 0;
            for (const [sid, p] of Object.entries(data.processes)) {
                if (data.streamInfo[sid]?.chatId === chatId) {
                    try { p.kill(); } catch(e) {}
                    delete data.processes[sid];
                    delete data.streamInfo[sid];
                    count++;
                }
            }
            await sock.sendMessage(chatId, { text: `🛑 تم إيقاف ${count} بث` });
        } else if (text === '3') {
            const streams = Object.values(data.streamInfo).filter(s => s.chatId === chatId);
            if (streams.length === 0) {
                await sock.sendMessage(chatId, { text: '📭 لا يوجد بثوث' });
            } else {
                let msg = '🎥 بثوثك:\n\n';
                for (const s of streams) {
                    msg += `📺 ${s.streamName}\n🆔 ${s.streamId}\n━━━━━━━━━━\n`;
                }
                await sock.sendMessage(chatId, { text: msg });
            }
        } else if (data.waitingFor === chatId) {
            if (data.userState === 'name') {
                data.streamName = text;
                data.userState = 'url';
                await sock.sendMessage(chatId, { text: '🔗 أرسل رابط البث:' });
            } else if (data.userState === 'url') {
                if (!text.startsWith('http')) {
                    await sock.sendMessage(chatId, { text: '❌ رابط غير صحيح' });
                    return;
                }
                data.streamUrl = text;
                data.userState = 'key';
                await sock.sendMessage(chatId, { text: '🔑 أرسل مفتاح البث:' });
            } else if (data.userState === 'key') {
                const streamId = startStream(chatId, data.streamName, data.streamUrl, text);
                await sock.sendMessage(chatId, { text: `✅ تم بدء البث!\n🆔 المعرف: ${streamId}` });
                data.waitingFor = null;
                data.userState = null;
            }
        } else {
            await sock.sendMessage(chatId, { text: '❌ أمر غير معروف. أرسل 1 أو 2 أو 3' });
        }
    });
}

console.log('🚀 جاري تشغيل البوت...');
startBot();
