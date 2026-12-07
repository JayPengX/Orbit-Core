// 問法律's articles carry their 章 (Jay 12-07: an answer gave A to E their
// articles, never their 罪名; 刑法 §319-3's is 妨害性隱私及不實性影像罪).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterOf, answerPrompt, readChat } from '../law-chat.js';

const rows = [
  ['C', '', '第 二 編 分則'],
  ['C', '', '第 二十八 章 妨害秘密罪'],
  ['A', '319', '…須告訴乃論。'],
  ['C', '', '第 二十八 章之一 妨害性隱私及不實性影像罪'],
  ['A', '319-3', '未經他人同意，無故重製、散布…其性影像者，處五年以下有期徒刑'],
  ['C', '', '第 一 節 通則'],
  ['A', '320', '…']
];

test('an article is under its 章 (and 節), never the 編', () => {
  const ch = chapterOf(rows);
  assert.equal(ch.get('319'), '第二十八章 妨害秘密罪');
  assert.equal(ch.get('319-3'), '第二十八章之一 妨害性隱私及不實性影像罪');
  assert.equal(ch.get('320'), '第二十八章之一 妨害性隱私及不實性影像罪　第一節 通則');
  assert.equal(chapterOf([['A', '1', '本法…']]).size, 0);
});

test('the answer reads each article with its 章 and is told to name the 罪名', () => {
  const p = answerPrompt(readChat({ q: '散布別人的性影像會怎樣' }), [{ p: 'C0000001', n: '中華民國刑法', key: '319-3', text: rows[4][2], ch: '第二十八章之一 妨害性隱私及不實性影像罪' }], () => '');
  assert.match(p, /\[cite "C0000001:319-3"\] 「中華民國刑法」第319條之3（第二十八章之一 妨害性隱私及不實性影像罪）/);
  assert.match(p, /name the crime \(罪名\)/);
});
