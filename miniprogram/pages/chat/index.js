const api = require("../../utils/api.js");

let contentSafety = null;
try {
  contentSafety = require("../../utils/content-safety.js");
} catch (e) {
  // bundle 未生成时跳过客户端预检
}

Page({
  data: {
    messages: [],
    input: "",
    sending: false,
    convId: null,
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  /**
   * 小程序使用 POST /api/chat/sync 非流式对话。
   * 输入侧可选 content-safety 预检；最终裁决在服务端。
   */
  send() {
    const text = this.data.input.trim();
    if (!text || this.data.sending) return;

    if (contentSafety && typeof contentSafety.classifyInput === "function") {
      const pre = contentSafety.classifyInput(text);
      if (pre.level === "hard") {
        wx.showToast({ title: pre.message || "无法发送", icon: "none" });
        return;
      }
    }

    const userIndex = this.data.messages.length;
    this.setData({
      input: "",
      sending: true,
      messages: this.data.messages.concat([{ role: "user", content: text }]),
    });

    api
      .post("/api/chat/sync", {
        conversationId: this.data.convId,
        text,
      })
      .then((data) => {
        if (data && data.retracted) {
          wx.showToast({
            title: data.message || "回复已撤回",
            icon: "none",
          });
          return;
        }
        if (data && data.assistant) {
          this.setData({
            messages: this.data.messages.concat([
              { role: "assistant", content: data.assistant },
            ]),
            convId: data.conversationId || this.data.convId,
          });
        } else if (data && data.guideRequired) {
          wx.showToast({
            title: data.message || "请打开 H5 完成该功能",
            icon: "none",
          });
        }
      })
      .catch((err) => {
        if (err && err.code === api.CONTENT_BLOCKED_CODE) {
          const msgs = this.data.messages.slice();
          if (msgs[userIndex] && msgs[userIndex].role === "user") {
            msgs.splice(userIndex, 1);
          }
          this.setData({ messages: msgs });
        }
        wx.showToast({
          title: (err && err.message) || "发送失败",
          icon: "none",
        });
      })
      .finally(() => {
        this.setData({ sending: false });
      });
  },
});
