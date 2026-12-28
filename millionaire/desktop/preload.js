// يخبر اللعبة أنها داخل غلاف، فلا تسجّل عامل خدمة.
require('electron').contextBridge.exposeInMainWorld('NATIVE', { desktop: true });
