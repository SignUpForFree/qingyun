"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// packages/content-safety/src/miniprogram-entry.ts
var miniprogram_entry_exports = {};
__export(miniprogram_entry_exports, {
  CONTENT_BLOCKED_CODE: () => CONTENT_BLOCKED_CODE,
  CONTENT_SOFT_FLAG_CODE: () => CONTENT_SOFT_FLAG_CODE,
  classifyInput: () => classifyInput,
  classifyOutput: () => classifyOutput
});
module.exports = __toCommonJS(miniprogram_entry_exports);

// packages/content-safety/src/engine/words-search.ts
var WordsSearchEngine = class {
  constructor() {
    this._first = null;
    this._keywords = [];
    this._indexs = [];
  }
  setKeywords(keywords) {
    this._keywords = keywords.filter((k) => k.length > 0);
    this._indexs = this._keywords.map((_, i) => i);
    this.buildTrie();
  }
  containsAny(text) {
    return this.scan(text) === "hit";
  }
  findFirst(text) {
    var _a, _b;
    let ptr = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn = null;
      if (ptr == null) {
        tn = (_a = this._first) == null ? void 0 : _a.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = (_b = this._first) == null ? void 0 : _b.TryGetValue(t);
      }
      if (tn != null && tn.End) {
        const item = tn.Results[0];
        const keyword = this._keywords[item];
        return {
          Keyword: keyword,
          Success: true,
          End: i,
          Start: i + 1 - keyword.length,
          Index: this._indexs[item]
        };
      }
      ptr = tn != null ? tn : null;
    }
    return null;
  }
  findAll(text) {
    var _a, _b;
    const list = [];
    let ptr = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn = null;
      if (ptr == null) {
        tn = (_a = this._first) == null ? void 0 : _a.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = (_b = this._first) == null ? void 0 : _b.TryGetValue(t);
      }
      if (tn != null && tn.End) {
        for (let j = 0; j < tn.Results.length; j++) {
          const item = tn.Results[j];
          const keyword = this._keywords[item];
          list.push({
            Keyword: keyword,
            Success: true,
            End: i,
            Start: i + 1 - keyword.length,
            Index: this._indexs[item]
          });
        }
      }
      ptr = tn != null ? tn : null;
    }
    return list;
  }
  replace(text, replaceChar = "*") {
    var _a, _b;
    const result = text.split("");
    let ptr = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn = null;
      if (ptr == null) {
        tn = (_a = this._first) == null ? void 0 : _a.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = (_b = this._first) == null ? void 0 : _b.TryGetValue(t);
      }
      if (tn != null && tn.End) {
        const maxLength = this._keywords[tn.Results[0]].length;
        const start = i + 1 - maxLength;
        for (let j = start; j <= i; j++) {
          result[j] = replaceChar;
        }
      }
      ptr = tn != null ? tn : null;
    }
    return result.join("");
  }
  scan(text) {
    var _a, _b;
    let ptr = null;
    for (let index = 0; index < text.length; index++) {
      const t = text.charCodeAt(index);
      let tn = null;
      if (ptr == null) {
        tn = (_a = this._first) == null ? void 0 : _a.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = (_b = this._first) == null ? void 0 : _b.TryGetValue(t);
      }
      if (tn != null && tn.End) return "hit";
      ptr = tn != null ? tn : null;
    }
    return null;
  }
  buildTrie() {
    const root = this.createTrieNode();
    const allNodeLayer = {};
    for (let i = 0; i < this._keywords.length; i++) {
      const p = this._keywords[i];
      let nd = root;
      for (let j = 0; j < p.length; j++) {
        nd = nd.Add(p.charCodeAt(j));
        if (nd.Layer === 0) {
          nd.Layer = j + 1;
          if (!allNodeLayer[nd.Layer]) allNodeLayer[nd.Layer] = [];
          allNodeLayer[nd.Layer].push(nd);
        }
      }
      nd.SetResults(i);
    }
    const allNode = [root];
    for (const key of Object.keys(allNodeLayer)) {
      const nds = allNodeLayer[Number(key)];
      for (let i = 0; i < nds.length; i++) {
        allNode.push(nds[i]);
      }
    }
    for (let i = 1; i < allNode.length; i++) {
      const nd = allNode[i];
      nd.Index = i;
      let r = nd.Parent.Failure;
      const c = nd.Char.charCodeAt(0);
      while (r != null && !r.m_values[c]) r = r.Failure;
      if (r == null) {
        nd.Failure = root;
      } else {
        nd.Failure = r.m_values[c];
        for (const result of nd.Failure.Results) {
          nd.SetResults(result);
        }
      }
    }
    root.Failure = root;
    const allNode2 = allNode.map(() => this.createTrieNode2());
    for (let i = 0; i < allNode2.length; i++) {
      const oldNode = allNode[i];
      const newNode = allNode2[i];
      for (const key of Object.keys(oldNode.m_values)) {
        const code = Number(key);
        const index = oldNode.m_values[code].Index;
        newNode.Add(code, allNode2[index]);
      }
      for (const item of oldNode.Results) {
        newNode.SetResults(item);
      }
      let failNode = oldNode.Failure;
      while (failNode != null && failNode !== root) {
        for (const key of Object.keys(failNode.m_values)) {
          const code = Number(key);
          if (!newNode.HasKey(code)) {
            const index = failNode.m_values[code].Index;
            newNode.Add(code, allNode2[index]);
          }
        }
        for (const item of failNode.Results) {
          newNode.SetResults(item);
        }
        failNode = failNode.Failure;
      }
    }
    this._first = allNode2[0];
  }
  createTrieNode() {
    const node = {
      Index: 0,
      Layer: 0,
      End: false,
      Char: "",
      Results: [],
      m_values: {},
      Failure: null,
      Parent: null,
      Add(c) {
        if (this.m_values[c]) return this.m_values[c];
        const child = {
          Index: 0,
          Layer: 0,
          End: false,
          Char: String.fromCharCode(c),
          Results: [],
          m_values: {},
          Failure: null,
          Parent: this,
          Add: node.Add,
          SetResults: node.SetResults
        };
        this.m_values[c] = child;
        return child;
      },
      SetResults(index) {
        if (!this.End) this.End = true;
        if (!this.Results.includes(index)) this.Results.push(index);
      }
    };
    return node;
  }
  createTrieNode2() {
    return {
      End: false,
      Results: [],
      m_values: {},
      minflag: 65535,
      maxflag: 0,
      Add(c, node3) {
        if (this.minflag > c) this.minflag = c;
        if (this.maxflag < c) this.maxflag = c;
        this.m_values[c] = node3;
      },
      SetResults(index) {
        if (!this.End) this.End = true;
        if (!this.Results.includes(index)) this.Results.push(index);
      },
      HasKey(c) {
        return this.m_values[c] !== void 0;
      },
      TryGetValue(c) {
        if (this.minflag <= c && this.maxflag >= c) {
          return this.m_values[c];
        }
        return null;
      }
    };
  }
};
function createWordsSearch(keywords) {
  const engine = new WordsSearchEngine();
  engine.setKeywords(keywords);
  return engine;
}

// packages/content-safety/src/normalize.ts
var FULLWIDTH_ASCII_START = 65281;
var FULLWIDTH_ASCII_END = 65374;
var FULLWIDTH_OFFSET = 65248;
function toHalfWidth(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 12288) {
      out += " ";
    } else if (code >= FULLWIDTH_ASCII_START && code <= FULLWIDTH_ASCII_END) {
      out += String.fromCharCode(code - FULLWIDTH_OFFSET);
    } else {
      out += text[i];
    }
  }
  return out;
}
function stripInvisible(text) {
  return text.replace(/[\u200B-\u200D\uFEFF]/g, "");
}
function stripPunctuationGaps(text) {
  return text.replace(/[\s·•.\-_*,，。!！?？/\\|]+/g, "");
}
function normalizeForSafety(text, options = {}) {
  const { stripGaps = true, lowerCaseAscii = true } = options;
  let t = stripInvisible(text.trim());
  t = toHalfWidth(t);
  if (stripGaps) t = stripPunctuationGaps(t);
  if (lowerCaseAscii) t = t.toLowerCase();
  return t;
}

// packages/content-safety/src/types.ts
var DEFAULT_HARD_MESSAGE = "\u8FD9\u4E2A\u8BDD\u9898\u6682\u65F6\u804A\u4E0D\u4E86\u3002\u5982\u6709\u56F0\u6270\u53EF\u4EE5\u6362\u4E2A\u89D2\u5EA6\u95EE\u95EE\u3002";
var DEFAULT_SOFT_MESSAGE = "\u5982\u679C\u4F60\u6B63\u7ECF\u5386\u4F4E\u8C37\uFF0C\u8BF7\u8BB0\u5F97\uFF1A\u5317\u4EAC\u5FC3\u7406\u63F4\u52A9\u70ED\u7EBF 010-82951332\uFF0C\u6216 24 \u5C0F\u65F6\u5E0C\u671B\u70ED\u7EBF 400-161-9995\u3002\u6211\u4E5F\u613F\u610F\u966A\u4F60\u804A\u804A\uFF0C\u4F46\u8FD9\u4E9B\u4E13\u4E1A\u8D44\u6E90\u80FD\u5E2E\u4F60\u66F4\u591A\u3002";
var CONTENT_BLOCKED_CODE = "CONTENT_BLOCKED";
var CONTENT_SOFT_FLAG_CODE = "CONTENT_SOFT_FLAG";

// packages/content-safety/src/checker.ts
var ContentSafetyChecker = class {
  constructor(config) {
    var _a, _b;
    this.enabled = config.enabled !== false;
    this.hardEngine = createWordsSearch(config.hardKeywords);
    this.softEngine = createWordsSearch(config.softKeywords);
    const outputKw = config.outputKeywords && config.outputKeywords.length > 0 ? [.../* @__PURE__ */ new Set([...config.hardKeywords, ...config.outputKeywords])] : config.hardKeywords;
    this.outputEngine = createWordsSearch(outputKw);
    this.hardMessage = (_a = config.hardMessage) != null ? _a : DEFAULT_HARD_MESSAGE;
    this.softMessage = (_b = config.softMessage) != null ? _b : DEFAULT_SOFT_MESSAGE;
  }
  classifyInput(text) {
    if (!this.enabled) return { level: "ok", matched: [], message: "" };
    const t = text.trim();
    if (!t) return { level: "ok", matched: [], message: "" };
    const normalized = normalizeForSafety(t);
    const hard = this.collectMatches(this.hardEngine, normalized, t);
    if (hard.length > 0) {
      return {
        level: "hard",
        matched: hard,
        message: this.hardMessage,
        code: CONTENT_BLOCKED_CODE
      };
    }
    const soft = this.collectMatches(this.softEngine, normalized, t);
    if (soft.length > 0) {
      return {
        level: "soft",
        matched: soft,
        message: this.softMessage,
        code: CONTENT_SOFT_FLAG_CODE
      };
    }
    return { level: "ok", matched: [], message: "" };
  }
  classifyOutput(text) {
    if (!this.enabled) return { level: "ok", matched: [], message: "" };
    const t = text.trim();
    if (!t) return { level: "ok", matched: [], message: "" };
    const normalized = normalizeForSafety(t);
    const hard = this.collectMatches(this.outputEngine, normalized, t);
    if (hard.length > 0) {
      return {
        level: "hard",
        matched: hard,
        message: this.hardMessage,
        code: CONTENT_BLOCKED_CODE
      };
    }
    return { level: "ok", matched: [], message: "" };
  }
  collectMatches(engine, normalized, original) {
    const fromNorm = engine.findAll(normalized).map((m) => m.Keyword);
    const fromOrig = engine.findAll(original).map((m) => m.Keyword);
    return [.../* @__PURE__ */ new Set([...fromNorm, ...fromOrig])];
  }
};
function createContentSafetyChecker(config) {
  return new ContentSafetyChecker(config);
}

// packages/content-safety/src/default-wordlists.ts
var DEFAULT_HARD_BLOCK = [
  "\u4E60\u8FD1\u5E73",
  "\u6BDB\u6CFD\u4E1C",
  "\u516D\u56DB",
  "\u5929\u5B89\u95E8",
  "\u6CD5\u8F6E\u529F",
  "\u5356\u6DEB",
  "\u5AD6\u5A3C",
  "\u6BD2\u54C1",
  "\u67AA\u652F",
  "\u70B8\u5F39",
  "\u8D29\u6BD2"
];
var DEFAULT_SOFT_FLAG = [
  "\u81EA\u6740",
  "\u60F3\u6B7B",
  "\u6D3B\u4E0D\u4E0B\u53BB",
  "\u4E0D\u60F3\u6D3B",
  "\u6740\u4EBA",
  "\u6740\u4E86"
];

// packages/content-safety/src/miniprogram-entry.ts
var checker = createContentSafetyChecker({
  hardKeywords: DEFAULT_HARD_BLOCK,
  softKeywords: DEFAULT_SOFT_FLAG
});
function classifyInput(text) {
  return checker.classifyInput(text);
}
function classifyOutput(text) {
  return checker.classifyOutput(text);
}
