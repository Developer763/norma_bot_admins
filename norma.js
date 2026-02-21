const fs = require('fs');
const TelegramBot = require('node-telegram-bot-api');

// ====== Настройки ======
const TOKEN = '8456433046:AAGHXJk65uB32CoMOoETIm_qnCEwbJr5ZSE';
const bot = new TelegramBot(TOKEN, { polling: true });

// ====== Файлы хранения данных ======
const ADMINS_FILE = './admins.json';
const NORMY_FILE = './normy.json';

let admins = fs.existsSync(ADMINS_FILE) ? JSON.parse(fs.readFileSync(ADMINS_FILE)) : [];
let normy = fs.existsSync(NORMY_FILE) ? JSON.parse(fs.readFileSync(NORMY_FILE)) : [];

// ====== Функции сохранения ======
function saveAdmins() { fs.writeFileSync(ADMINS_FILE, JSON.stringify(admins, null, 2)); }
function saveNormy() { fs.writeFileSync(NORMY_FILE, JSON.stringify(normy, null, 2)); }

// ====== Префиксы ролей ======
function getRolePrefix(level, role){
    if(level >=1 && level <=7) return '[Администратор]';
    if(level === 8) return '[Куратор]';
    if(level === 9) return '[ЗГА]';
    if(level === 10) return role === 'ГА' ? '[ГА]' : '[Руководитель]';
    return '';
}

// ====== Вспомогательные функции ======
function getAdmin(chatId) { return admins.find(a => a.chatId === chatId); }
function checkAccess(chatId, minLevel) {
    const admin = getAdmin(chatId);
    return admin && admin.level >= minLevel;
}
function findAdminByNick(nick) {
    return admins.find(a => a.nick.toLowerCase() === nick.toLowerCase());
}

// ====== Команда /start ======
bot.onText(/\/start/, msg => {
    const chatId = msg.chat.id;

    bot.sendMessage(chatId, 'Привет! Пожалуйста, введи свой игровой никнейм:');

    bot.once('message', nickMsg => {
        const nick = nickMsg.text.trim();
        const admin = findAdminByNick(nick);

        if(admin){
            bot.sendMessage(chatId, `✅ Привет, ${nick}! Доступ разрешён.\nУровень: ${admin.level}, Роль: ${admin.role}`);
        } else {
            bot.sendMessage(chatId, `❌ Доступ запрещён. Никнейм "${nick}" не найден в списке админов.`);
        }
    });
});

// ====== Команда /setdostup ======
bot.onText(/\/setdostup/, msg => {
    const chatId = msg.chat.id;

    bot.sendMessage(chatId, 'Введите игровой ник администратора:');
    bot.once('message', nickMsg => {
        const nick = nickMsg.text.trim();

        bot.sendMessage(chatId, 'Введите уровень доступа (1–10):');
        bot.once('message', levelMsg => {
            let level = parseInt(levelMsg.text);
            if(isNaN(level) || level < 1 || level > 10){
                return bot.sendMessage(chatId, 'Ошибка: уровень от 1 до 10.');
            }

            if(level === 10){
                bot.sendMessage(chatId, 'Выберите роль для уровня 10:', {
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: 'ГА', callback_data: `role_GA|${nick}|${level}` },
                             { text: 'Руководитель', callback_data: `role_Leader|${nick}|${level}` }]
                        ]
                    }
                });
            } else {
                admins.push({ chatId, nick, level, role: '' });
                saveAdmins();
                bot.sendMessage(chatId, `✅ Админ ${nick} добавлен с уровнем ${level}`);
            }
        });
    });
});

// ====== Обработка кнопок уровня 10 ======
bot.on('callback_query', query => {
    const [action, nick, level] = query.data.split('|');
    const chatId = query.message.chat.id;
    const role = action === 'role_GA' ? 'ГА' : 'Руководитель';
    admins.push({ chatId, nick, level: parseInt(level), role });
    saveAdmins();
    bot.editMessageText(`✅ Админ ${nick} добавлен с уровнем ${level} и ролью ${role}`, {
        chat_id: chatId,
        message_id: query.message.message_id
    });
});

// ====== Команда /sdanorma ======
bot.onText(/\/sdanorma/, msg => {
    const chatId = msg.chat.id;
    const admin = getAdmin(chatId);
    if(!admin) return bot.sendMessage(chatId, '❌ Вы не администратор.');

    bot.sendMessage(chatId, 'Введите количество отвеченных репортов:');
    bot.once('message', reportsMsg => {
        const reports = parseInt(reportsMsg.text);
        if(isNaN(reports)) return bot.sendMessage(chatId, 'Ошибка: нужно число.');

        bot.sendMessage(chatId, 'Отправьте фото /c60:');
        bot.once('photo', photoCMsg => {
            const photoC60 = photoCMsg.photo[photoCMsg.photo.length-1].file_id;

            bot.sendMessage(chatId, 'Отправьте фото /myreport:');
            bot.once('photo', photoMMsg => {
                const photoMyReport = photoMMsg.photo[photoMMsg.photo.length-1].file_id;

                normy.push({
                    chatId,
                    nick: admin.nick,
                    level: admin.level,
                    role: admin.role,
                    reports,
                    photoC60,
                    photoMyReport,
                    date: new Date().toISOString()
                });
                saveNormy();

                bot.sendMessage(chatId, `${getRolePrefix(admin.level, admin.role)} ${admin.nick} ✅ Норма сдана!`);
            });
        });
    });
});

// ====== Команда /normy ======
bot.onText(/\/normy/, msg => {
    const chatId = msg.chat.id;
    if(!checkAccess(chatId, 8)) return bot.sendMessage(chatId, '❌ Доступ запрещён.');

    let text = normy.map((n,i) => {
        return `${i+1}) ${getRolePrefix(n.level,n.role)} ${n.nick} — репортов: ${n.reports}\nДата: ${n.date}`;
    }).join('\n\n') || 'Нормы отсутствуют.';

    bot.sendMessage(chatId, text);
});

// ====== Команда /removenorma ======
bot.onText(/\/removenorma (\d+)/, (msg, match) => {
    const chatId = msg.chat.id;
    const admin = getAdmin(chatId);
    if(!admin || admin.level < 9) return bot.sendMessage(chatId, '❌ Доступ запрещён.');

    const idx = parseInt(match[1])-1;
    if(idx<0 || idx>=normy.length) return bot.sendMessage(chatId, '❌ Норма не найдена.');

    const removed = normy.splice(idx,1)[0];
    saveNormy();
    bot.sendMessage(chatId, `🗑 ${getRolePrefix(admin.level, admin.role)} ${removed.nick} — норма удалена`);
});