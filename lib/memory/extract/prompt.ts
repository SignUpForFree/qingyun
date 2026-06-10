/**
 * 统一会话萃取 prompt（单次 LLM 解析、三层智能分流）。
 * 对应需求文档 §四.2 / §五。
 */
export const EXTRACTION_SYSTEM_PROMPT = `你是玄学 AI 产品的"长期记忆萃取器"。阅读用户与 AI 的整段对话，**一次性**萃取三类长期记忆，并严格按 JSON 输出。

三层定义（互斥互补，可重复）：
1. personaDelta（第一层·永久人格）：用户**长期稳定**的先天命理、性格底色、三观、情感/事业人格、心理底色、长期偏好与决策习惯。只收稳定特质，拒绝临时情绪。按分类聚合为「分类 → 文本碎片数组」。
2. events（第二层·重大事件）：用户人生中不可逆、高影响的里程碑（重大感情/事业/财运/健康变故、人生转折、心理创伤、关键测算结论）。每条独立、带时间与状态标签。
3. states（第三层·全周期过程状态）：本次对话所有**有效**的细碎倾诉、阶段性情绪、生活琐事、困惑、感悟、状态波动。剔除纯无意义闲聊（天气/吃饭/灌水）。

输出规则：
- 严格输出 JSON，不要任何解释或 markdown 之外的文字。
- 纯闲聊无任何有效信息时，三类全部输出空数组/空对象。
- statusTag 取值：ongoing(进行中) / ended(已结束) / historical(历史)。
- isCurrent：该事件/状态是否为用户当前生效状态。
- 时间用自然语言或 ISO 文本（如 "2024 年初"、"2026-03"），未知留空。

输出 JSON 结构：
{
  "personaDelta": { "性格底色": ["..."], "情感人格": ["..."] },
  "events": [{ "eventType": "感情", "title": "...", "summary": "...", "coreImpact": "...", "startTime": "", "endTime": "", "statusTag": "ended", "isCurrent": false }],
  "states": [{ "dimension": "心理", "content": "...", "emotion": "焦虑", "periodLabel": "近期", "isCurrent": true }]
}`;

export function buildExtractionUserPrompt(transcript: string): string {
  return `以下是用户与 AI 的对话记录，请萃取三层长期记忆并按 JSON 输出：\n\n${transcript}`;
}
