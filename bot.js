const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { spawn } = require('child_process');

// إعدادات البوت
const CONFIG = {
    MASTER_ADMIN_NUMBER: "212687711889",  // ⚠️ استبدل برقم واتساب الخاص بك
    MAX_CONCURRENT_STREAMS: 20,
    RTMP_SERVER: "rtmps://live-api-s.facebook.com:443/rtmp/"
};

// قاعدة البيانات
let data = {
    users: {},
    processes: {},
    streamInfo: {},
    streamCounter: 0,
    waitingFor: null,
    userState: null,
    streamName: null,
    streamUrl: null
};

// دوال البث
function startStream(chatId, streamName, streamUrl, streamKey) {
    const streamId = ++data.streamCounter;
    const rtmpUrl = `${CONFIG.RTMP_SERVER}${streamKey}`;
    
    const cmd = [
        "ffmpeg", "-re", "-i", streamUrl,
        "-c:v", "libx264", "-preset", "veryfast",
        "-b:v", "1000k", "-maxrate", "1000k", "-bufsize", "2000k",
        "-vf", "scale=854:480", "-r", "30",
        "-c:a", "aac", "-b:a", "128k",
        "-f", "flv", rtmpUrl
    ];
    
    console.log(`🎬 بدء البث: ${cmd.join(' ')}`);
    
    const process = spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore' });
    process.unref();
    
    data.processes[streamId] = process;
    data.streamInfo[streamId] = { streamId, chatId, streamName, startTime: new Date() };
    
    return streamId;
}

function stopStream(chatId, streamId = null) {
    let stopped = 0;
    for (const [sid, process] of Object.entries(data.processes)) {
        const stream = data.streamInfo[sid];
        if (stream && stream.chatId === chatId && (streamId === null || sid == streamId)) {
            try { process.kill('SIGTERM'); } catch(e) {}
            delete data.processes[sid];
            delete data.streamInfo[sid];
            stopped++;
        }
    }
    return stopped;
}

async function sendMessage(client, to, text) {
    try {
        await client.sendMessage(to, text);
        console.log(`📨 تم الإرسال إلى ${to}`);
    } catch (err) {
        console.error(`خطأ في الإرسال: ${err}`);
    }
}

function getMainMenu() {
    return `✨ *IMRAN - VIP STREAMING* ✨

┌─────────────────┐
│ 1️⃣ 🎮 بدء بث       │
│ 2️⃣ 🛑 إيقاف البث   │
│ 3️⃣ 📊 بثوثي        │
└─────────────────┘

📝 أرسل رقم الخيار:`;
}

async function handleMessage(client, message) {
    const chatId = message.from;
    const text = message.body.trim();
    
    console.log(`📩 رسالة من ${chatId}: ${text}`);
    
    if (!data.users[chatId]) {
        data.users[chatId] = true;
        await sendMessage(client, chatId, `✨ *مرحباً بك في بوت IMRAN* ✨\n\n${getMainMenu()}`);
        return;
    }
    
    if (text === "1" || text === "1️⃣") {
        data.userState = chatId;
        data.waitingFor = "stream_name";
        await sendMessage(client, chatId, "📝 *أرسل اسم البث:*");
        return;
    }
    
    if (text === "2" || text === "2️⃣") {
        const count = stopStream(chatId);
        await sendMessage(client, chatId, `🛑 *تم إيقاف ${count} بث*`);
        return;
    }
    
    if (text === "3" || text === "3️⃣") {
        const streams = Object.values(data.streamInfo).filter(s => s.chatId === chatId);
        if (streams.length === 0) {
            await sendMessage(client, chatId, "📭 *لا يوجد بثوث حالياً*");
        } else {
            let msg = "🎥 *بثوثك الحالية*\n\n";
            for (const s of streams) {
                const duration = Math.floor((new Date() - s.startTime) / 1000);
                const minutes = Math.floor(duration / 60);
                msg += `📺 *${s.streamName}*\n🆔 \`${s.streamId}\`\n⏱️ ${minutes} دقيقة\n━━━━━━━━━━━━━━━━\n`;
            }
            await sendMessage(client, chatId, msg);
        }
        return;
    }
    
    if (data.waitingFor === "stream_name" && data.userState === chatId) {
        data.streamName = text;
        data.waitingFor = "stream_url";
        await sendMessage(client, chatId, "🔗 *أرسل رابط البث (URL):*");
        return;
    }
    
    if (data.waitingFor === "stream_url" && data.userState === chatId) {
        if (!text.startsWith('http')) {
            await sendMessage(client, chatId, "❌ الرابط يجب أن يبدأ بـ http://");
            return;
        }
        data.streamUrl = text;
        data.waitingFor = "stream_key";
        await sendMessage(client, chatId, "🔑 *أرسل مفتاح البث (Stream Key):*");
        return;
    }
    
    if (data.waitingFor === "stream_key" && data.userState === chatId) {
        const streamId = startStream(chatId, data.streamName, data.streamUrl, text);
        await sendMessage(client, chatId, `✅ *تم بدء البث بنجاح!*\n\n🆔 معرف البث: \`${streamId}\``);
        data.waitingFor = null;
        data.userState = null;
        data.streamName = null;
        data.streamUrl = null;
        return;
    }
    
    await sendMessage(client, chatId, getMainMenu());
}

// إنشاء عميل واتساب
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
});

client.on('qr', (qr) => {
    console.log('\n🔐 امسح رمز QR باستخدام واتساب');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('✅ البوت يعمل الآن!');
});

client.on('message', async (message) => {
    if (message.fromMe) return;
    try {
        await handleMessage(client, message);
    } catch (err) {
        console.error('خطأ:', err);
    }
});

console.log('🚀 جاري تشغيل البوت...');
client.initialize();
