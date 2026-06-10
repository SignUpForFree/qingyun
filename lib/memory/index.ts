/**
 * 四层长期记忆系统（@qingyun/memory 模块）
 *
 * 公开 API：
 *   - maybeExtract        会话结束后统一萃取（三层分流），挂 chat route finally
 *   - retrieveMemory      RAG 检索（persona 始终 + 向量召回 + 状态后置过滤）
 *   - buildMemoryPromptBlock  把检索结果拼成注入 prompt 的文本块
 *   - registerMemoryJobs  注册 3 个定时补漏 job（instrumentation 调）
 *   - isMemoryEnabled     总开关（MEMORY_ENABLED=1 才生效）
 *
 * 存储分工：SQLite 结构化真相源 + Milvus 向量 ANN；第四层 10 轮窗口复用 summarizer。
 * 整套默认关闭，未配置 Milvus/embedding 时主链路零影响。
 *
 * 注：当前置于 lib/memory；待 monorepo 抽出 @qingyun/core 后整体平移至 packages/memory。
 */
export { isMemoryEnabled } from "./config";
export { maybeExtract, shouldExtract } from "./extract/trigger";
export { runExtraction } from "./extract/service";
export {
  retrieveMemory,
  buildMemoryPromptBlock,
  type RetrievedMemory,
} from "./retrieve/service";
export { classifyRecallScope } from "./retrieve/classify";
export { registerMemoryJobs } from "./jobs";
export type { ExtractionResult, MemoryHit, RecallScope } from "./types";
