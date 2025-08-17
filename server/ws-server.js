import WebSocket, { WebSocketServer } from 'ws';
import fs from 'fs/promises';
import path from 'path';
import http from 'http';
import express from 'express';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';

// جایگزین __dirname در ES Module
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 8080;
const FILE_PORT = 8081;
const messagesFile = path.join(__dirname, 'messages.json');
const usersFile = path.join(__dirname, 'users.json');
const chatConfigFile = path.join(__dirname, 'chat.json');
const mediaDir = path.join(__dirname, 'media');

if (!existsSync(mediaDir)) {
  mkdirSync(mediaDir, { recursive: true });
}

const app = express();
app.use('/media', express.static(mediaDir));

const server = http.createServer(app);
server.listen(FILE_PORT, () => {
  console.log(`File server running on http://192.168.1.166:${FILE_PORT}`);
});

const wss = new WebSocketServer({ port: PORT });

const ADMIN_USERNAME = 'yasin2349';
const ADMIN_PASSWORD = '23498531';

wss.on('connection', (ws) => {
  console.log('New client connected');

  ws.on('message', async (data) => {
    let messageData;
    try {
      messageData = JSON.parse(data.toString('utf8'));
    } catch (error) {
      console.error('Error parsing message:', error);
      return;
    }

    // Handle auth first
    if (!ws.user && messageData.type === 'auth') {
      const { username, password, color } = messageData;
      if (!username || !password || !color) {
        ws.send(JSON.stringify({ type: 'auth_error', message: 'اطلاعات ناقص' }));
        ws.close();
        return;
      }

      try {
        let users = [];
        try {
          const userData = await fs.readFile(usersFile, 'utf8');
          users = JSON.parse(userData);
        } catch (err) {
          if (err.code !== 'ENOENT') throw err;
        }

        let user = users.find(u => u.username === username);

        if (user) {
          if (user.password !== password) {
            ws.send(JSON.stringify({ type: 'auth_error', message: 'پسورد اشتباه' }));
            ws.close();
            return;
          }
          if (user.banned) {
            ws.send(JSON.stringify({ type: 'auth_error', message: 'شما بلاک شده‌اید' }));
            ws.close();
            return;
          }
          user.color = color; // Update color
        } else {
          if (username === ADMIN_USERNAME && password !== ADMIN_PASSWORD) {
            ws.send(JSON.stringify({ type: 'auth_error', message: 'نام ادمین رزرو شده' }));
            ws.close();
            return;
          }
          user = { username, password, color, banned: false };
          users.push(user);
        }

        await fs.writeFile(usersFile, JSON.stringify(users, null, 2));

        ws.user = { ...user, isAdmin: username === ADMIN_USERNAME };

        ws.send(JSON.stringify({ type: 'auth_success', isAdmin: ws.user.isAdmin }));

        // Send chat config
        let chatConfig;
        try {
          chatConfig = JSON.parse(await fs.readFile(chatConfigFile, 'utf8'));
        } catch {
          chatConfig = { imageUrl: '', locked: false };
          await fs.writeFile(chatConfigFile, JSON.stringify(chatConfig, null, 2));
        }
        ws.send(JSON.stringify({ type: 'chat_config', imageUrl: chatConfig.imageUrl, locked: chatConfig.locked }));

        // Send history
        let messages = [];
        try {
          messages = JSON.parse(await fs.readFile(messagesFile, 'utf8'));
        } catch {}
        ws.send(JSON.stringify({ type: 'history', data: messages }));

        // Welcome message
        ws.send(JSON.stringify({ text: 'به چت روم خوش آمدید!', timestamp: new Date().toISOString(), system: true }));
      } catch (err) {
        console.error('Error during auth:', err);
        ws.send(JSON.stringify({ type: 'auth_error', message: 'خطا در سرور' }));
        ws.close();
      }
      return;
    }

    // If not authenticated, ignore
    if (!ws.user) {
      ws.close();
      return;
    }

    // Load chat config for checks
    let chatConfig = JSON.parse(await fs.readFile(chatConfigFile, 'utf8')) || { imageUrl: '', locked: false };

    // Handle message only if not locked or admin
    if (messageData.type === 'message' && chatConfig.locked && !ws.user.isAdmin) {
      ws.send(JSON.stringify({ type: 'error', message: 'چت قفل است' }));
      return;
    }

    // Handle typing, stop_typing, seen
    if (['typing', 'stop_typing', 'seen'].includes(messageData.type)) {
      wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify(messageData));
        }
      });
      return;
    }

    // Handle edit
    if (messageData.type === 'edit') {
      try {
        let messages = JSON.parse(await fs.readFile(messagesFile, 'utf8'));
        const msgIndex = messages.findIndex(msg => msg.id === messageData.id);
        if (msgIndex !== -1) {
          const targetMsg = messages[msgIndex];
          if (targetMsg.userName !== ws.user.username && !ws.user.isAdmin) return;
          messages[msgIndex].text = messageData.text;
          messages[msgIndex].edited = true;
          await fs.writeFile(messagesFile, JSON.stringify(messages, null, 2));
          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(messageData));
          });
        }
      } catch (err) {
        console.error('Error editing message:', err);
      }
      return;
    }

    // Handle delete
    if (messageData.type === 'delete') {
      try {
        let messages = JSON.parse(await fs.readFile(messagesFile, 'utf8'));
        const msgIndex = messages.findIndex(msg => msg.id === messageData.id);
        if (msgIndex !== -1) {
          const targetMsg = messages[msgIndex];
          if (targetMsg.userName !== ws.user.username && !ws.user.isAdmin) return;
          messages = messages.filter(msg => msg.id !== messageData.id);
          await fs.writeFile(messagesFile, JSON.stringify(messages, null, 2));
          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(messageData));
          });
        }
      } catch (err) {
        console.error('Error deleting message:', err);
      }
      return;
    }

    // Handle delete_all
    if (messageData.type === 'delete_all' && ws.user.isAdmin) {
      try {
        await fs.writeFile(messagesFile, '[]');
        wss.clients.forEach(client => {
          if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: 'delete_all' }));
        });
      } catch (err) {
        console.error('Error deleting all messages:', err);
      }
      return;
    }

    // Handle block
    if (messageData.type === 'block' && ws.user.isAdmin) {
      const { targetUsername } = messageData;
      try {
        let users = JSON.parse(await fs.readFile(usersFile, 'utf8')) || [];
        const targetUser = users.find(u => u.username === targetUsername);
        if (targetUser && targetUser.username !== ADMIN_USERNAME) {
          targetUser.banned = true;
          await fs.writeFile(usersFile, JSON.stringify(users, null, 2));
          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN && client.user && client.user.username === targetUsername) {
              client.send(JSON.stringify({ type: 'banned' }));
              client.close();
            }
          });
        }
      } catch (err) {
        console.error('Error blocking user:', err);
      }
      return;
    }

    // Handle unblock
    if (messageData.type === 'unblock' && ws.user.isAdmin) {
      const { targetUsername } = messageData;
      try {
        let users = JSON.parse(await fs.readFile(usersFile, 'utf8')) || [];
        const targetUser = users.find(u => u.username === targetUsername);
        if (targetUser) {
          targetUser.banned = false;
          await fs.writeFile(usersFile, JSON.stringify(users, null, 2));
        }
      } catch (err) {
        console.error('Error unblocking user:', err);
      }
      return;
    }

    // Handle toggle_lock
    if (messageData.type === 'toggle_lock' && ws.user.isAdmin) {
      chatConfig.locked = !chatConfig.locked;
      await fs.writeFile(chatConfigFile, JSON.stringify(chatConfig, null, 2));
      wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({ type: 'lock_status', locked: chatConfig.locked }));
        }
      });
      return;
    }

    // Handle change_chat_image
    if (messageData.type === 'change_chat_image' && ws.user.isAdmin) {
      if (messageData.media) {
        try {
          const base64Data = messageData.media.data.replace(/^data:image\/\w+;base64,/, '');
          const buffer = Buffer.from(base64Data, 'base64');
          const fileName = `chat_${Date.now()}.jpg`;
          const filePath = path.join(mediaDir, fileName);
          await fs.writeFile(filePath, buffer);
          chatConfig.imageUrl = `http://192.168.1.166:${FILE_PORT}/media/${fileName}`;
          await fs.writeFile(chatConfigFile, JSON.stringify(chatConfig, null, 2));
          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
              client.send(JSON.stringify({ type: 'chat_image', url: chatConfig.imageUrl }));
            }
          });
        } catch (err) {
          console.error('Error changing chat image:', err);
        }
      }
      return;
    }

    // Handle media for messages
    if (messageData.media) {
      try {
        const base64Data = messageData.media.data.replace(/^data:[\w/]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        const ext = path.extname(messageData.media.name) || '';
        const fileName = `${Date.now()}${ext}`;
        const filePath = path.join(mediaDir, fileName);
        await fs.writeFile(filePath, buffer);
        messageData.media.url = `http://192.168.1.166:${FILE_PORT}/media/${fileName}`;
        delete messageData.media.data;
      } catch (err) {
        console.error('Error saving media:', err);
        return;
      }
    }

    // Timestamp and user info
    if (!messageData.timestamp) messageData.timestamp = new Date().toISOString();
    messageData.userName = ws.user.username;
    messageData.userColor = ws.user.color;

    // Save message
    try {
      let messages = JSON.parse(await fs.readFile(messagesFile, 'utf8')) || [];
      messageData.id = Date.now();
      messages.push(messageData);
      await fs.writeFile(messagesFile, JSON.stringify(messages, null, 2));
    } catch (err) {
      console.error('Error saving message:', err);
    }

    // Broadcast message
    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(messageData));
    });
  });

  ws.on('close', () => console.log('Client disconnected'));
  ws.on('error', (error) => console.error('WebSocket error:', error));
});

console.log('WebSocket server running on ws://192.168.1.166:8080');