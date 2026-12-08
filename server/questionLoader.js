// โหลดและตรวจสอบความถูกต้องของคลังคำถาม JSON (ป.2 / ป.3) — รองรับ Node 18+

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = path.resolve(__dirname, '../data/questions');

const GRADE_TO_FILE = Object.freeze({
  'ป.2': 'grade2.json',
  'ป.3': 'grade3.json',
});

/**
 * ตรวจสอบโครงสร้างคำถามทีละข้อ (ต้องมี ชั้น, ตัวชี้วัด, โจทย์, ภาพ, ตัวเลือก 3 ข้อ, คำตอบ 0..2, คำอธิบาย)
 */
export function validateQuestionBank(bank, expectedGrade) {
  if (!bank || typeof bank !== 'object') {
    throw new Error('ไฟล์คำถามต้องเป็น JSON Object');
  }
  if (!Array.isArray(bank.questions) || bank.questions.length === 0) {
    throw new Error('ไฟล์คำถามต้องมีรายการ questions อย่างน้อย 1 ข้อ');
  }
  const seenIds = new Set();
  for (let i = 0; i < bank.questions.length; i += 1) {
    const q = bank.questions[i];
    const prefix = 'คำถามข้อที่ ' + (i + 1) + ' (' + (q && q.id ? q.id : 'ไม่มี id') + ')';
    if (!q || typeof q !== 'object') {
      throw new Error(prefix + ': ข้อมูลไม่ถูกต้อง');
    }
    if (!q.id || typeof q.id !== 'string' || seenIds.has(q.id)) {
      throw new Error(prefix + ': id ต้องไม่ว่างและไม่ซ้ำ');
    }
    seenIds.add(q.id);
    if (expectedGrade && q.grade !== expectedGrade) {
      throw new Error(prefix + ': ชั้นไม่ตรงกับ ' + expectedGrade);
    }
    if (typeof q.indicator !== 'string' || !q.indicator.trim()) {
      throw new Error(prefix + ': ขาดตัวชี้วัด (indicator)');
    }
    if (typeof q.prompt !== 'string' || !q.prompt.trim()) {
      throw new Error(prefix + ': ขาดโจทย์ (prompt)');
    }
    if (q.image !== null && typeof q.image !== 'string') {
      throw new Error(prefix + ': ฟิลด์ภาพ (image) ต้องเป็น path string หรือ null');
    }
    if (typeof q.image === 'string' && /^https?:\/\//i.test(q.image)) {
      throw new Error(prefix + ': ห้ามใช้ภาพจาก URL ภายนอก/CDN (' + q.image + ')');
    }
    if (!Array.isArray(q.choices) || q.choices.length !== 3) {
      throw new Error(prefix + ': ต้องมีตัวเลือกครบ 3 ตัวเลือกพอดี');
    }
    for (let c = 0; c < 3; c += 1) {
      if (typeof q.choices[c] !== 'string' || !q.choices[c].trim()) {
        throw new Error(prefix + ': ตัวเลือกที่ ' + (c + 1) + ' ต้องเป็นข้อความที่ไม่ว่าง');
      }
    }
    if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 2) {
      throw new Error(prefix + ': answerIndex ต้องเป็นจำนวนเต็ม 0, 1 หรือ 2');
    }
    if (typeof q.explanation !== 'string' || !q.explanation.trim()) {
      throw new Error(prefix + ': ขาดคำอธิบาย (explanation)');
    }
  }
  return bank;
}

/**
 * โหลดคลังคำถามจากไฟล์ JSON ตามระดับชั้น ('ป.2' หรือ 'ป.3')
 */
export function loadQuestionBank(grade) {
  const filename = GRADE_TO_FILE[grade];
  if (!filename) {
    throw new Error('ไม่รองรับระดับชั้น: ' + grade + ' (รองรับเฉพาะ ป.2 และ ป.3)');
  }
  const fullPath = path.join(QUESTIONS_DIR, filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed = JSON.parse(raw);
  return validateQuestionBank(parsed, grade);
}
