/**
 * ToolGood.Words WordsSearch — TypeScript port
 * Source: https://github.com/toolgood/ToolGood.Words (Apache-2.0)
 * Algorithm: Aho-Corasick double-array trie
 */

export interface WordsSearchMatch {
  Keyword: string;
  Success: boolean;
  End: number;
  Start: number;
  Index: number;
}

interface TrieNode {
  Index: number;
  Layer: number;
  End: boolean;
  Char: string;
  Results: number[];
  m_values: Record<number, TrieNode>;
  Failure: TrieNode | null;
  Parent: TrieNode | null;
  Add(c: number): TrieNode;
  SetResults(index: number): void;
}

interface TrieNode2 {
  End: boolean;
  Results: number[];
  m_values: Record<number, TrieNode2>;
  minflag: number;
  maxflag: number;
  Add(c: number, node3: TrieNode2): void;
  SetResults(index: number): void;
  HasKey(c: number): boolean;
  TryGetValue(c: number): TrieNode2 | null | undefined;
}

export class WordsSearchEngine {
  private _first: TrieNode2 | null = null;
  private _keywords: string[] = [];
  private _indexs: number[] = [];

  setKeywords(keywords: string[]): void {
    this._keywords = keywords.filter((k) => k.length > 0);
    this._indexs = this._keywords.map((_, i) => i);
    this.buildTrie();
  }

  containsAny(text: string): boolean {
    return this.scan(text) === "hit";
  }

  findFirst(text: string): WordsSearchMatch | null {
    let ptr: TrieNode2 | null = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn: TrieNode2 | null | undefined = null;
      if (ptr == null) {
        tn = this._first?.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = this._first?.TryGetValue(t);
      }
      if (tn != null && tn.End) {
        const item = tn.Results[0];
        const keyword = this._keywords[item];
        return {
          Keyword: keyword,
          Success: true,
          End: i,
          Start: i + 1 - keyword.length,
          Index: this._indexs[item],
        };
      }
      ptr = tn ?? null;
    }
    return null;
  }

  findAll(text: string): WordsSearchMatch[] {
    const list: WordsSearchMatch[] = [];
    let ptr: TrieNode2 | null = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn: TrieNode2 | null | undefined = null;
      if (ptr == null) {
        tn = this._first?.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = this._first?.TryGetValue(t);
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
            Index: this._indexs[item],
          });
        }
      }
      ptr = tn ?? null;
    }
    return list;
  }

  replace(text: string, replaceChar = "*"): string {
    const result = text.split("");
    let ptr: TrieNode2 | null = null;
    for (let i = 0; i < text.length; i++) {
      const t = text.charCodeAt(i);
      let tn: TrieNode2 | null | undefined = null;
      if (ptr == null) {
        tn = this._first?.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = this._first?.TryGetValue(t);
      }
      if (tn != null && tn.End) {
        const maxLength = this._keywords[tn.Results[0]].length;
        const start = i + 1 - maxLength;
        for (let j = start; j <= i; j++) {
          result[j] = replaceChar;
        }
      }
      ptr = tn ?? null;
    }
    return result.join("");
  }

  private scan(text: string): "hit" | null {
    let ptr: TrieNode2 | null = null;
    for (let index = 0; index < text.length; index++) {
      const t = text.charCodeAt(index);
      let tn: TrieNode2 | null | undefined = null;
      if (ptr == null) {
        tn = this._first?.TryGetValue(t);
      } else {
        tn = ptr.TryGetValue(t);
        if (!tn) tn = this._first?.TryGetValue(t);
      }
      if (tn != null && tn.End) return "hit";
      ptr = tn ?? null;
    }
    return null;
  }

  private buildTrie(): void {
    const root = this.createTrieNode();

    const allNodeLayer: Record<number, TrieNode[]> = {};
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

    const allNode: TrieNode[] = [root];
    for (const key of Object.keys(allNodeLayer)) {
      const nds = allNodeLayer[Number(key)];
      for (let i = 0; i < nds.length; i++) {
        allNode.push(nds[i]);
      }
    }

    for (let i = 1; i < allNode.length; i++) {
      const nd = allNode[i];
      nd.Index = i;
      let r = nd.Parent!.Failure;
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

    const allNode2: TrieNode2[] = allNode.map(() => this.createTrieNode2());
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

      let failNode: TrieNode | null = oldNode.Failure;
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

  private createTrieNode(): TrieNode {
    const node: TrieNode = {
      Index: 0,
      Layer: 0,
      End: false,
      Char: "",
      Results: [],
      m_values: {},
      Failure: null,
      Parent: null,
      Add(c: number) {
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
          SetResults: node.SetResults,
        } as TrieNode;
        this.m_values[c] = child;
        return child;
      },
      SetResults(index: number) {
        if (!this.End) this.End = true;
        if (!this.Results.includes(index)) this.Results.push(index);
      },
    };
    return node;
  }

  private createTrieNode2(): TrieNode2 {
    return {
      End: false,
      Results: [],
      m_values: {},
      minflag: 0xffff,
      maxflag: 0,
      Add(c: number, node3: TrieNode2) {
        if (this.minflag > c) this.minflag = c;
        if (this.maxflag < c) this.maxflag = c;
        this.m_values[c] = node3;
      },
      SetResults(index: number) {
        if (!this.End) this.End = true;
        if (!this.Results.includes(index)) this.Results.push(index);
      },
      HasKey(c: number) {
        return this.m_values[c] !== undefined;
      },
      TryGetValue(c: number) {
        if (this.minflag <= c && this.maxflag >= c) {
          return this.m_values[c];
        }
        return null;
      },
    };
  }
}

export function createWordsSearch(keywords: string[]): WordsSearchEngine {
  const engine = new WordsSearchEngine();
  engine.setKeywords(keywords);
  return engine;
}
