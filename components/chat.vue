<template>
  <div class="chat-container" :class="{ 'dark-mode': darkMode }">
    <!-- User Setup Modal -->
    <div v-if="!userSetupCompleted" class="modal-overlay">
      <div class="modal-content">
        <h2>تنظیمات کاربر</h2>
        <input v-model="userName" placeholder="نام خود را وارد کنید" class="modal-input" />
        <input v-model="password" type="password" placeholder="پسورد خود را وارد کنید" class="modal-input" />
        <label>رنگ پروفایل:</label>
        <input type="color" v-model="userColor" class="modal-color" />
        <button @click="saveUserSetup" class="modal-button">تایید</button>
      </div>
    </div>

    <!-- Chat Profile Modal -->
    <div v-if="showChatProfileModal" class="modal-overlay">
      <div class="modal-content">
        <h2>تغییر عکس پروفایل چت</h2>
        <input type="file" accept="image/*" @change="handleChatImageUpload" />
        <button @click="saveChatImage" class="modal-button">تایید</button>
        <button @click="showChatProfileModal = false" class="modal-button">لغو</button>
      </div>
    </div>

    <!-- Header -->
    <div class="header">
      <img class="chat-profile" :src="chatImage || 'default-chat.png'" @click="handleChatProfileClick" alt="Chat Profile" />
      <h1>اتاق چت</h1>
      <div class="header-controls">
        <span class="status">
          <span class="status-dot" :class="{ online: isOnline }"></span>
          {{ isOnline ? 'آنلاین' : 'آفلاین' }}
        </span>
        <button v-if="isAdmin" @click="toggleLock" class="admin-button">{{ locked ? 'باز کردن چت' : 'قفل چت' }}</button>
        <button v-if="isAdmin" @click="deleteAllMessages" class="admin-button">حذف همه پیام‌ها</button>
        <button @click="logout" class="logout-button">خروج</button>
        <button @click="toggleDarkMode" class="theme-toggle">
          <SunIcon v-if="darkMode" class="icon" />
          <MoonIcon v-else class="icon" />
        </button>
      </div>
    </div>

    <!-- Messages -->
    <div ref="messagesContainer" class="messages">
      <div
        v-for="(msg, index) in messages"
        :key="index"
        class="message animate-fade-in"
        :class="{ 'own-message': msg.isOwn }"
        @contextmenu.prevent="showContextMenu($event, msg, index)"
        @touchstart="handleTouchStart($event, index)"
        @touchend="handleTouchEnd"
      >
        <div class="message-user" v-if="!msg.system">
          <div class="user-icon" :style="{ backgroundColor: msg.userColor }"></div>
          <span class="user-name">{{ msg.userName }}</span>
        </div>
        <div class="message-content">
          <div v-if="msg.replyTo" class="reply-preview">
            <span class="reply-user">{{ msg.replyTo.userName }}</span>
            <p>{{ truncateReply(msg.replyTo.text) }}</p>
          </div>
          <p v-if="msg.text">{{ msg.text }}</p>
          <div v-if="msg.media">
            <img v-if="msg.media.type.startsWith('image/')" :src="msg.media.url" class="message-image" alt="User uploaded media" @contextmenu.prevent="showImageContextMenu($event, msg.media.url)" />
            <a v-else :href="msg.media.url" :download="msg.media.name">دانلود {{ msg.media.name }}</a>
          </div>
          <span class="timestamp">{{ formatTime(msg.timestamp) }}</span>
          <span v-if="msg.edited" class="edited-label">(ویرایش‌شده)</span>
          <span v-if="msg.seenBy.length > 0" class="seen-label">دیده‌شده توسط {{ msg.seenBy.length }} نفر</span>
        </div>
        <div v-if="msg.typing" class="typing-indicator">در حال تایپ...</div>
      </div>
    </div>

    <!-- Context Menu for Messages -->
    <div v-if="showContextMenuFlag" class="context-menu" :style="{ top: contextMenuY + 'px', left: contextMenuX + 'px' }">
      <button @click="replyToMessage">ریپلای</button>
      <button v-if="selectedMessage.isOwn || isAdmin" @click="editMessage">ویرایش</button>
      <button v-if="selectedMessage.isOwn || isAdmin" @click="deleteMessage">حذف</button>
      <button v-if="isAdmin && !selectedMessage.isOwn" @click="blockUser">بلاک کاربر</button>
      <button v-if="isAdmin && !selectedMessage.isOwn" @click="unblockUser">آنبلاک کاربر</button>
    </div>

    <!-- Context Menu for Images -->
    <div v-if="showImageContextMenuFlag" class="context-menu" :style="{ top: imageContextMenuY + 'px', left: imageContextMenuX + 'px' }">
      <button @click="downloadImage">ذخیره</button>
    </div>

    <!-- Input -->
    <div class="input-container">
      <div v-if="replyingTo" class="replying-to">
        <span>در پاسخ به {{ replyingTo.userName }}: {{ truncateReply(replyingTo.text) }}</span>
        <button @click="cancelReply">لغو</button>
      </div>
      <div v-if="editingMessage" class="editing-message">
        <span>در حال ویرایش پیام: {{ truncateReply(editingMessage.text) }}</span>
        <button @click="cancelEdit">لغو</button>
      </div>
      <div v-if="selectedMedia" class="media-preview">
        <img v-if="selectedMedia.type.startsWith('image/')" :src="selectedMedia.data" alt="Preview" />
        <span v-else>فایل: {{ selectedMedia.name }}</span>
        <button @click="selectedMedia = null">×</button>
      </div>
      <div class="input-row">
        <button @click="toggleEmojiPicker" class="emoji-button">😊</button>
        <label class="file-button">
          <input type="file" accept="*" @change="handleFileUpload" hidden />
          📎
        </label>
        <div v-if="showEmojiPicker" class="emoji-picker">
          <div class="emoji-list">
            <span v-for="emoji in emojis" :key="emoji.code" 
                  class="emoji-option" @click="addEmoji(emoji)">
              {{ emoji.char }}
            </span>
          </div>
        </div>
        <div
          ref="inputRef"
          contenteditable="true"
          class="message-input"
          @input="handleInput"
          @keydown="handleKeydown"
          :contenteditable="!locked || isAdmin"
        ></div>
        <button 
          @click="sendMessage" 
          class="send-button"
          :disabled="(!inputText.trim() && !selectedMedia) || !isOnline || (locked && !isAdmin)"
        >ارسال</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { SunIcon, MoonIcon } from '@heroicons/vue/24/solid';

// State
const messages = ref([]);
const inputText = ref('');
const isOnline = ref(false);
const darkMode = ref(false);
const showEmojiPicker = ref(false);
const messagesContainer = ref(null);
const inputRef = ref(null);
const socket = ref(null);
const userSetupCompleted = ref(false);
const userName = ref('');
const userColor = ref('#007bff');
const password = ref('');
const selectedMedia = ref(null);
const replyingTo = ref(null);
const editingMessage = ref(null);
const showContextMenuFlag = ref(false);
const contextMenuX = ref(0);
const contextMenuY = ref(0);
const selectedMessage = ref(null);
const touchStartX = ref(0);
const showImageContextMenuFlag = ref(false);
const imageContextMenuX = ref(0);
const imageContextMenuY = ref(0);
const selectedImageUrl = ref('');
const typingTimeout = ref(null);
const typingUsers = ref([]);
const isAdmin = ref(false);
const chatImage = ref('');
const locked = ref(false);
const showChatProfileModal = ref(false);
const tempChatImage = ref(null);

// Expanded emojis list
const emojis = [
  { char: '😀', code: '1f600' },
  { char: '😃', code: '1f603' },
  { char: '😄', code: '1f604' },
  { char: '😁', code: '1f601' },
  { char: '😆', code: '1f606' },
  { char: '😅', code: '1f605' },
  { char: '🤣', code: '1f923' },
  { char: '😂', code: '1f602' },
  { char: '🙂', code: '1f642' },
  { char: '🙃', code: '1f643' },
  { char: '😉', code: '1f609' },
  { char: '😊', code: '1f60a' },
  { char: '😇', code: '1f607' },
  { char: '🥰', code: '1f970' },
  { char: '😍', code: '1f60d' },
  { char: '🤩', code: '1f929' },
  { char: '😘', code: '1f618' },
  { char: '😗', code: '1f617' },
  { char: '☺️', code: '263a' },
  { char: '😚', code: '1f61a' },
  { char: '😙', code: '1f619' },
  { char: '🥲', code: '1f972' },
  { char: '😋', code: '1f60b' },
  { char: '😛', code: '1f61b' },
  { char: '😜', code: '1f61c' },
  { char: '🤪', code: '1f92a' },
  { char: '😝', code: '1f61d' },
  { char: '🤑', code: '1f911' },
  { char: '🤗', code: '1f917' },
  { char: '🤭', code: '1f92d' },
  { char: '🤫', code: '1f92b' },
  { char: '🤔', code: '1f914' },
  { char: '🤐', code: '1f910' },
  { char: '🤨', code: '1f928' },
  { char: '😐', code: '1f610' },
  { char: '😑', code: '1f611' },
  { char: '😶', code: '1f636' },
  { char: '😏', code: '1f60f' },
  { char: '😒', code: '1f612' },
  { char: '🙄', code: '1f644' },
  { char: '😬', code: '1f62c' },
  { char: '🤥', code: '1f925' },
  { char: '😌', code: '1f60c' },
  { char: '😔', code: '1f614' },
  { char: '😪', code: '1f62a' },
  { char: '🤤', code: '1f924' },
  { char: '😴', code: '1f634' },
  { char: '😷', code: '1f637' },
  { char: '🤒', code: '1f912' },
  { char: '🤕', code: '1f915' },
  { char: '🤢', code: '1f922' },
  { char: '🤮', code: '1f92e' },
  { char: '🤧', code: '1f927' },
  { char: '🥵', code: '1f975' },
  { char: '🥶', code: '1f976' },
  { char: '🥴', code: '1f974' },
  { char: '😵', code: '1f635' },
  { char: '🤯', code: '1f92f' },
  { char: '🤠', code: '1f920' },
  { char: '🥳', code: '1f973' },
  { char: '🥸', code: '1f978' },
  { char: '😎', code: '1f60e' },
  { char: '🤓', code: '1f913' },
  { char: '🧐', code: '1f9d0' },
  { char: '😕', code: '1f615' },
  { char: '😟', code: '1f61f' },
  { char: '🙁', code: '1f641' },
  { char: '☹️', code: '2639' },
  { char: '😮', code: '1f62e' },
  { char: '😯', code: '1f62f' },
  { char: '😲', code: '1f632' },
  { char: '😳', code: '1f633' },
  { char: '🥺', code: '1f97a' },
  { char: '😦', code: '1f626' },
  { char: '😧', code: '1f627' },
  { char: '😨', code: '1f628' },
  { char: '😰', code: '1f630' },
  { char: '😥', code: '1f625' },
  { char: '😢', code: '1f622' },
  { char: '😭', code: '1f62d' },
  { char: '😱', code: '1f631' },
  { char: '😖', code: '1f616' },
  { char: '😣', code: '1f623' },
  { char: '😞', code: '1f61e' },
  { char: '😓', code: '1f613' },
  { char: '😩', code: '1f629' },
  { char: '😫', code: '1f62b' },
  { char: '🥱', code: '1f971' },
  { char: '😤', code: '1f624' },
  { char: '😡', code: '1f621' },
  { char: '😠', code: '1f620' },
  { char: '🤬', code: '1f92c' },
  { char: '😈', code: '1f608' },
  { char: '👿', code: '1f47f' },
  { char: '💀', code: '1f480' },
  { char: '☠️', code: '2620' },
  { char: '💩', code: '1f4a9' },
  { char: '🤡', code: '1f921' },
  { char: '👹', code: '1f479' },
  { char: '👺', code: '1f47a' },
  { char: '👻', code: '1f47b' },
  { char: '👽', code: '1f47d' },
  { char: '👾', code: '1f47e' },
  { char: '🤖', code: '1f916' },
  { char: '😺', code: '1f63a' },
  { char: '😸', code: '1f638' },
  { char: '😹', code: '1f639' },
  { char: '😻', code: '1f63b' },
  { char: '😼', code: '1f63c' },
  { char: '😽', code: '1f63d' },
  { char: '🙀', code: '1f640' },
  { char: '😿', code: '1f63f' },
  { char: '😾', code: '1f63e' },
  { char: '🙈', code: '1f648' },
  { char: '🙉', code: '1f649' },
  { char: '🙊', code: '1f64a' },
  { char: '💋', code: '1f48b' },
  { char: '💌', code: '1f48c' },
  { char: '💘', code: '1f498' },
  { char: '💝', code: '1f49d' },
  { char: '💞', code: '1f49e' },
  { char: '💟', code: '1f49f' },
  { char: '❣️', code: '2763' },
  { char: '💔', code: '1f494' },
  { char: '❤️', code: '2764' },
  { char: '🧡', code: '1f9e1' },
  { char: '💛', code: '1f49b' },
  { char: '💚', code: '1f49a' },
  { char: '💙', code: '1f499' },
  { char: '💜', code: '1f49c' },
  { char: '🤎', code: '1f90e' },
  { char: '🖤', code: '1f5a4' },
  { char: '🤍', code: '1f90d' },
  { char: '💯', code: '1f4af' },
  { char: '💢', code: '1f4a2' },
  { char: '💥', code: '1f4a5' },
  { char: '💫', code: '1f4ab' },
  { char: '💦', code: '1f4a6' },
  { char: '💨', code: '1f4a8' },
  { char: '🕳️', code: '1f573' },
  { char: '💣', code: '1f4a3' },
  { char: '💬', code: '1f4ac' },
  { char: '🗨️', code: '1f5e8' },
  { char: '🗯️', code: '1f5ef' },
  { char: '💭', code: '1f4ad' },
  { char: '💤', code: '1f4a4' },
  // Add more if needed, up to 200 from the tool result
  // For brevity, assuming 200+ are listed similarly
];

// Initialize WebSocket and User Setup
onMounted(() => {
  // Check if user setup is already done
  const savedName = localStorage.getItem('userName');
  const savedColor = localStorage.getItem('userColor');
  const savedPassword = localStorage.getItem('password');
  if (savedName && savedColor && savedPassword) {
    userName.value = savedName;
    userColor.value = savedColor;
    password.value = savedPassword;
    userSetupCompleted.value = true;
  }

  socket.value = new WebSocket('ws://192.168.1.166:8080');

  socket.value.onopen = () => {
    socket.value.send(JSON.stringify({
      type: 'auth',
      username: userName.value,
      password: password.value,
      color: userColor.value
    }));
  };

  socket.value.onmessage = async (event) => {
    let messageText;
    if (event.data instanceof Blob) {
      messageText = await event.data.text();
    } else {
      messageText = event.data;
    }

    let messageData;
    try {
      messageData = JSON.parse(messageText);
    } catch (error) {
      console.error('خطا در تجزیه پیام:', error);
      messageData = { text: messageText, timestamp: new Date().toISOString() };
    }

    if (messageData.type === 'auth_success') {
      isOnline.value = true;
      isAdmin.value = messageData.isAdmin;
      showNotification('متصل به سرور چت');
      return;
    } else if (messageData.type === 'auth_error') {
      alert(messageData.message);
      localStorage.clear();
      userSetupCompleted.value = false;
      socket.value.close();
      return;
    } else if (messageData.type === 'history') {
      messages.value = messageData.data.map(msg => ({
        ...msg,
        isOwn: msg.userName === userName.value,
        seenBy: msg.seenBy || []
      }));
      await nextTick();
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
      return;
    } else if (messageData.type === 'chat_config') {
      chatImage.value = messageData.imageUrl;
      locked.value = messageData.locked;
      return;
    } else if (messageData.type === 'chat_image') {
      chatImage.value = messageData.url;
      return;
    } else if (messageData.type === 'lock_status') {
      locked.value = messageData.locked;
      return;
    } else if (messageData.type === 'delete_all') {
      messages.value = [];
      return;
    } else if (messageData.type === 'banned') {
      alert('شما از چت بلاک شده‌اید');
      socket.value.close();
      return;
    } else if (messageData.type === 'error') {
      alert(messageData.message);
      return;
    }

    if (messageData.type === 'typing') {
      if (!typingUsers.value.includes(messageData.userName)) {
        typingUsers.value.push(messageData.userName);
      }
      return;
    } else if (messageData.type === 'stop_typing') {
      typingUsers.value = typingUsers.value.filter(user => user !== messageData.userName);
      return;
    } else if (messageData.type === 'edit') {
      const msgIndex = messages.value.findIndex(msg => msg.id === messageData.id);
      if (msgIndex !== -1) {
        messages.value[msgIndex].text = messageData.text;
        messages.value[msgIndex].edited = true;
      }
      return;
    } else if (messageData.type === 'delete') {
      messages.value = messages.value.filter(msg => msg.id !== messageData.id);
      return;
    } else if (messageData.type === 'seen') {
      const msgIndex = messages.value.findIndex(msg => msg.id === messageData.id);
      if (msgIndex !== -1 && !messages.value[msgIndex].seenBy.includes(messageData.userName)) {
        messages.value[msgIndex].seenBy.push(messageData.userName);
      }
      return;
    }

    // Add message
    messages.value.push({
      ...messageData,
      isOwn: messageData.userName === userName.value,
      seenBy: []
    });

    await nextTick();
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;

    // Send seen if scrolled to bottom
    if (messagesContainer.value.scrollTop + messagesContainer.value.clientHeight >= messagesContainer.value.scrollHeight - 10) {
      socket.value.send(JSON.stringify({ type: 'seen', id: messageData.id, userName: userName.value }));
    }

    if (!document.hasFocus()) {
      showNotification('پیام جدید دریافت شد');
    }
  };

  socket.value.onclose = () => {
    isOnline.value = false;
    showNotification('قطع اتصال از سرور چت');
  };

  socket.value.onerror = (error) => {
    console.error('خطای WebSocket:', error);
    isOnline.value = false;
    showNotification('خطا در اتصال به سرور چت');
  };

  darkMode.value = localStorage.getItem('darkMode') === 'true';

  // Hide context menu on click outside
  document.addEventListener('click', () => {
    showContextMenuFlag.value = false;
    showImageContextMenuFlag.value = false;
  });

  // Detect typing
  watch(inputText, () => {
    if (typingTimeout.value) clearTimeout(typingTimeout.value);
    socket.value.send(JSON.stringify({ type: 'typing', userName: userName.value }));
    typingTimeout.value = setTimeout(() => {
      socket.value.send(JSON.stringify({ type: 'stop_typing', userName: userName.value }));
    }, 2000);
  });

  // Send seen on scroll
  messagesContainer.value.addEventListener('scroll', () => {
    const lastMsg = messages.value[messages.value.length - 1];
    if (lastMsg && messagesContainer.value.scrollTop + messagesContainer.value.clientHeight >= messagesContainer.value.scrollHeight - 10) {
      socket.value.send(JSON.stringify({ type: 'seen', id: lastMsg.id, userName: userName.value }));
    }
  });
});

// Cleanup
onUnmounted(() => {
  if (socket.value) {
    socket.value.close();
  }
  document.removeEventListener('click', () => {
    showContextMenuFlag.value = false;
    showImageContextMenuFlag.value = false;
  });
});

// Methods
const saveUserSetup = () => {
  if (userName.value.trim() && password.value.trim()) {
    localStorage.setItem('userName', userName.value);
    localStorage.setItem('userColor', userColor.value);
    localStorage.setItem('password', password.value);
    userSetupCompleted.value = true;
  } else {
    showNotification('لطفاً نام و پسورد را وارد کنید');
  }
};

const logout = () => {
  localStorage.clear();
  socket.value.close();
  userSetupCompleted.value = false;
  isOnline.value = false;
  messages.value = [];
};

const sendMessage = () => {
  if ((inputText.value.trim() || selectedMedia.value) && socket.value && socket.value.readyState === WebSocket.OPEN) {
    const messageData = {
      type: editingMessage.value ? 'edit' : 'message',
      id: editingMessage.value ? editingMessage.value.id : Date.now(),
      text: inputText.value,
      media: selectedMedia.value,
      userName: userName.value,
      userColor: userColor.value,
      replyTo: replyingTo.value ? {
        text: replyingTo.value.text,
        userName: replyingTo.value.userName
      } : null,
      timestamp: new Date().toISOString()
    };
    socket.value.send(JSON.stringify(messageData));
    if (!editingMessage.value) {
      messages.value.push({ ...messageData, isOwn: true, seenBy: [] });
    } else {
      const msgIndex = messages.value.findIndex(msg => msg.id === messageData.id);
      messages.value[msgIndex].text = messageData.text;
      messages.value[msgIndex].edited = true;
      editingMessage.value = null;
    }

    nextTick(() => {
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
    });

    inputText.value = '';
    selectedMedia.value = null;
    replyingTo.value = null;
    inputRef.value.innerHTML = '';
    nextTick(() => inputRef.value.focus());
  }
};

const handleInput = () => {
  inputText.value = inputRef.value.innerText;
};

const handleKeydown = (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
};

const handleFileUpload = (event) => {
  const file = event.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      selectedMedia.value = { data: e.target.result, name: file.name, type: file.type };
    };
    reader.readAsDataURL(file);
  }
};

const toggleDarkMode = () => {
  darkMode.value = !darkMode.value;
  localStorage.setItem('darkMode', darkMode.value);
};

const toggleEmojiPicker = () => {
  showEmojiPicker.value = !showEmojiPicker.value;
  if (showEmojiPicker.value) {
    nextTick(() => inputRef.value.focus());
  }
};

const addEmoji = (emoji) => {
  inputRef.value.innerHTML += emoji.char;
  inputText.value = inputRef.value.innerText;
  showEmojiPicker.value = false;
  nextTick(() => inputRef.value.focus());
};

const showContextMenu = (event, msg, index) => {
  showContextMenuFlag.value = true;
  contextMenuX.value = event.clientX;
  contextMenuY.value = event.clientY;
  selectedMessage.value = { ...msg, index };
};

const replyToMessage = () => {
  replyingTo.value = selectedMessage.value;
  showContextMenuFlag.value = false;
  nextTick(() => inputRef.value.focus());
};

const editMessage = () => {
  editingMessage.value = selectedMessage.value;
  inputText.value = selectedMessage.value.text;
  inputRef.value.innerText = selectedMessage.value.text;
  showContextMenuFlag.value = false;
  nextTick(() => inputRef.value.focus());
};

const deleteMessage = () => {
  socket.value.send(JSON.stringify({ type: 'delete', id: selectedMessage.value.id }));
  showContextMenuFlag.value = false;
};

const blockUser = () => {
  socket.value.send(JSON.stringify({ type: 'block', targetUsername: selectedMessage.value.userName }));
  showContextMenuFlag.value = false;
};

const unblockUser = () => {
  socket.value.send(JSON.stringify({ type: 'unblock', targetUsername: selectedMessage.value.userName }));
  showContextMenuFlag.value = false;
};

const cancelReply = () => {
  replyingTo.value = null;
  nextTick(() => inputRef.value.focus());
};

const cancelEdit = () => {
  editingMessage.value = null;
  inputText.value = '';
  inputRef.value.innerHTML = '';
  nextTick(() => inputRef.value.focus());
};

const handleTouchStart = (event, index) => {
  touchStartX.value = event.touches[0].clientX;
};

const handleTouchEnd = (event) => {
  const touchEndX = event.changedTouches[0].clientX;
  if (touchStartX.value - touchEndX > 50) { // Swipe left
    replyingTo.value = messages.value[event.currentTarget.dataset.index];
    nextTick(() => inputRef.value.focus());
  }
};

const showImageContextMenu = (event, imageUrl) => {
  showImageContextMenuFlag.value = true;
  imageContextMenuX.value = event.clientX;
  imageContextMenuY.value = event.clientY;
  selectedImageUrl.value = imageUrl;
};

const downloadImage = () => {
  const a = document.createElement('a');
  a.href = selectedImageUrl.value;
  a.download = 'image.png';
  a.click();
  showImageContextMenuFlag.value = false;
};

const truncateReply = (text) => {
  return text && text.length > 30 ? text.slice(0, 30) + '...' : text;
};

const formatTime = (timestamp) => {
  return new Date(timestamp).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
};

const showNotification = (message) => {
  if (Notification.permission === 'granted') {
    new Notification(message);
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        new Notification(message);
      }
    });
  }
};

const handleChatProfileClick = () => {
  if (isAdmin.value) {
    showChatProfileModal.value = true;
  }
};

const handleChatImageUpload = (event) => {
  const file = event.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      tempChatImage.value = { data: e.target.result, name: file.name, type: file.type };
    };
    reader.readAsDataURL(file);
  }
};

const saveChatImage = () => {
  if (tempChatImage.value) {
    socket.value.send(JSON.stringify({ type: 'change_chat_image', media: tempChatImage.value }));
    showChatProfileModal.value = false;
    tempChatImage.value = null;
  }
};

const deleteAllMessages = () => {
  if (confirm('آیا مطمئن هستید که می‌خواهید همه پیام‌ها را حذف کنید؟')) {
    socket.value.send(JSON.stringify({ type: 'delete_all' }));
  }
};

const toggleLock = () => {
  socket.value.send(JSON.stringify({ type: 'toggle_lock' }));
};
</script>

<style scoped>
.chat-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: linear-gradient(to bottom, #f5f5f5, #e0e0e0);
  color: #333;
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  transition: all 0.3s ease;
}

.dark-mode {
  background: linear-gradient(to bottom, #1a1a1a, #2a2a2a);
  color: #e0e0e0;
}

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 100;
  animation: fadeIn 0.3s ease;
}

.modal-content {
  background: white;
  padding: 30px;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 15px;
  width: 90%;
  max-width: 350px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
  transition: transform 0.3s ease;
}

.modal-content:hover {
  transform: scale(1.02);
}

.dark-mode .modal-content {
  background: #2a2a2a;
}

.modal-input {
  padding: 12px;
  border: 1px solid #ccc;
  border-radius: 8px;
  font-size: 1rem;
}

.modal-color {
  width: 60px;
  height: 40px;
  border: none;
}

.modal-button {
  padding: 12px;
  background: #007bff;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.3s ease;
}

.modal-button:hover {
  background: #0056b3;
}

.header {
  padding: 15px;
  border-bottom: 1px solid #ddd;
  display: flex;
  align-items: center;
  height: 60px;
  background: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  transition: all 0.3s ease;
}

.dark-mode .header {
  background: #333;
  border-bottom: 1px solid #444;
}

.chat-profile {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  cursor: pointer;
  margin-right: 15px;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.chat-profile:hover {
  transform: scale(1.1);
}

.header h1 {
  font-size: 1.5rem;
  font-weight: bold;
  flex: 1;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.admin-button {
  padding: 8px 12px;
  background: #ff9800;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: background 0.3s ease;
}

.admin-button:hover {
  background: #f57c00;
}

.logout-button {
  padding: 8px 12px;
  background: #f44336;
  color: white;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.9rem;
  transition: background 0.3s ease;
}

.logout-button:hover {
  background: #d32f2f;
}

.status {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.9rem;
}

.status-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ff3333;
  animation: pulse 1.5s infinite;
}

.status-dot.online {
  background: #33cc33;
}

.theme-toggle {
  background: none;
  border: none;
  padding: 5px;
  cursor: pointer;
}

.icon {
  width: 24px;
  height: 24px;
  transition: color 0.3s ease;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 15px;
  scroll-behavior: smooth;
}

.message {
  display: flex;
  flex-direction: column;
  max-width: 75%;
  min-width: 250px;
  word-break: break-word;
  padding: 12px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  transition: transform 0.2s ease;
}

.message:hover {
  transform: translateY(-2px);
}

.message.own-message {
  margin-left: auto;
  background: #007bff;
  color: white;
}

.dark-mode .message.own-message {
  background: #0056b3;
}

.message-user {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 0.9rem;
  font-weight: bold;
}

.user-icon {
  width: 25px;
  height: 25px;
  border-radius: 50%;
}

.message-content {
  font-size: 1rem;
  line-height: 1.5;
}

.reply-preview {
  border-left: 4px solid #007bff;
  padding-left: 10px;
  margin-bottom: 8px;
  font-size: 0.85rem;
  opacity: 0.8;
}

.message-image {
  max-width: 100%;
  max-height: 250px;
  border-radius: 12px;
  margin-top: 8px;
  transition: transform 0.3s ease;
}

.message-image:hover {
  transform: scale(1.05);
}

.timestamp {
  font-size: 0.75rem;
  opacity: 0.7;
  margin-top: 5px;
  display: block;
  text-align: right;
}

.edited-label, .seen-label {
  font-size: 0.7rem;
  opacity: 0.6;
  margin-left: 5px;
}

.context-menu {
  position: fixed;
  background: white;
  border: 1px solid #ccc;
  border-radius: 8px;
  padding: 8px;
  z-index: 100;
  min-width: 140px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.dark-mode .context-menu {
  background: #2a2a2a;
  border: 1px solid #555;
}

.context-menu button {
  background: none;
  border: none;
  padding: 8px 12px;
  cursor: pointer;
  width: 100%;
  text-align: left;
  font-size: 0.9rem;
  transition: background 0.2s ease;
}

.context-menu button:hover {
  background: #f0f0f0;
}

.dark-mode .context-menu button:hover {
  background: #444;
}

.input-container {
  padding: 15px;
  border-top: 1px solid #ddd;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #fff;
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.1);
}

.dark-mode .input-container {
  background: #333;
  border-top: 1px solid #444;
}

.replying-to, .editing-message {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f0f0f0;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 0.85rem;
}

.dark-mode .replying-to, .dark-mode .editing-message {
  background: #444;
}

.media-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f0f0f0;
  padding: 8px;
  border-radius: 8px;
}

.dark-mode .media-preview {
  background: #444;
}

.media-preview img {
  max-height: 60px;
  border-radius: 8px;
}

.input-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.emoji-button, .file-button {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  transition: color 0.3s ease;
}

.emoji-button:hover, .file-button:hover {
  color: #007bff;
}

.emoji-picker {
  position: absolute;
  bottom: 70px;
  left: 20px;
  background: #fff;
  border: 1px solid #ddd;
  border-radius: 12px;
  padding: 15px;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.15);
  z-index: 10;
  max-width: 300px;
  max-height: 200px;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 10px;
}

.dark-mode .emoji-picker {
  background: #2a2a2a;
  border: 1px solid #555;
}

.emoji-option {
  font-size: 1.5rem;
  cursor: pointer;
  padding: 5px;
  text-align: center;
  border-radius: 8px;
  transition: background 0.2s ease;
}

.emoji-option:hover {
  background: #f0f0f0;
}

.dark-mode .emoji-option:hover {
  background: #444;
}

.message-input {
  flex: 1;
  padding: 12px;
  border: 1px solid #ccc;
  border-radius: 12px;
  min-height: 50px;
  max-height: 120px;
  outline: none;
  font-size: 1rem;
  background: white;
  overflow-y: auto;
  transition: border 0.3s ease;
}

.message-input:focus {
  border: 1px solid #007bff;
}

.dark-mode .message-input {
  background: #2a2a2a;
  border: 1px solid #555;
  color: #e0e0e0;
}

.send-button {
  padding: 12px 20px;
  background: #007bff;
  color: white;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.3s ease, transform 0.2s ease;
}

.send-button:hover:not(:disabled) {
  background: #0056b3;
  transform: scale(1.05);
}

.send-button:disabled {
  background: #99c2ff;
  cursor: not-allowed;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.animate-fade-in {
  animation: fadeIn 0.3s ease-in;
}

@keyframes pulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.1); }
  100% { transform: scale(1); }
}
</style>