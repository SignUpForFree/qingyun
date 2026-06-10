const api = require("../../utils/api.js");
const { streamChat } = require("../../utils/stream.js");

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

    // 优先走分块流式（微信流协议）；基础库过旧 / 失败时降级到 /api/chat/sync
    this.sendStreaming(text, userIndex);
  },

  /**
   * 流式：wx.request enableChunked + onChunkReceived 消费后端 SSE 帧。
   * token 事件实时拼接到最后一条 assistant 气泡，体验与 H5 一致。
   */
  sendStreaming(text, userIndex) {
    const app = getApp();
    const baseUrl = (app && app.globalData && app.globalData.baseUrl) || "";
    const jwt = app && app.globalData && app.globalData.jwt;

    const aiIndex = this.data.messages.length;
    let started = false;
    let acc = "";

    const ensureBubble = () => {
      if (started) return;
      started = true;
      this.setData({
        messages: this.data.messages.concat([{ role: "assistant", content: "" }]),
      });
    };

    const task = streamChat({
      baseUrl,
      path: "/api/chat",
      jwt,
      body: { conversationId: this.data.convId, text },
      onEvent: (evt) => {
        if (evt.type === "meta" && evt.data && evt.data.conversationId) {
          this.setData({ convId: evt.data.conversationId });
        } else if (evt.type === "token") {
          ensureBubble();
          acc += typeof evt.data === "string" ? evt.data : "";
          this.setData({ ["messages[" + aiIndex + "].content"]: acc });
        } else if (evt.type === "card") {
          // 引导卡（八字/梅花/解梦/抽签）→ 提示去 H5 完成（小程序暂不渲染卡）
          ensureBubble();
          const tip = (evt.data && evt.data.content) || "请在 H5 内完成该功能";
          this.setData({ ["messages[" + aiIndex + "].content"]: acc || tip });
        }
      },
      onDone: () => {
        this.setData({ sending: false });
      },
      onError: (err) => {
        if (err && err.message === "CHUNKED_UNSUPPORTED") {
          this.sendSync(text, userIndex);
          return;
        }
        this.setData({ sending: false });
        wx.showToast({ title: (err && err.message) || "发送失败", icon: "none" });
      },
    });
    this._streamTask = task;
  },

  /** 非流式兜底（旧基础库 / 流式失败） */
  sendSync(text, userIndex) {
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
