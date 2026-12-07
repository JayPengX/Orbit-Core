// A 第三審 judgment's gist for the chat: what the court held (惟查…), not
// the recital of when an appeal is allowed (Jay 12-07: a 上訴駁回 was cited
// for a side point of the lower court's list, out of context).
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgmentGist } from '../law-more.js';

const page = `<div class="htmlcontent"><div>最高法院刑事判決</div><div>主　文</div><div>上訴駁回。</div><div>理　由</div>
<div>壹、原判決犯罪事實欄一之(一)至(三)部分</div><div>一、按刑事訴訟法第377條規定，上訴於第三審法院，非以判決違背法令為理由，不得為之。是提起第三審上訴，應以原判決違背法令為理由，係屬法定要件。如果上訴理由書狀並未依據卷內訴訟資料，具體指摘原判決不適用何種法則，均應認其上訴為違背法律上之程式，予以駁回。又上訴第三審法院之案件，是否以判決違背法令為上訴理由，應就上訴人之上訴理由書狀，加以審查。至判決究有無違法，與上訴是否以違法為理由，係屬二事。</div>
<div>二、本件經原審審理結果，認定上訴人有販賣竊錄他人性影像之犯行，依想像競合犯之例，從一重論處刑法第319條之3第4項後段之罪刑。${'並說明其理由。'.repeat(60)}</div>
<div>三、上訴意旨略以：應論以集合犯之一罪。</div>
<div>四、惟查：刑法第319條之3第4項後段將販賣他人遭竊錄之性影像作為處罰之對象，尚難認本即含有反覆實行之特徵，應予分論併罰。</div></div>`;

test('a 第三審 gist drops the appeal recital and keeps what the court held', () => {
  const g = judgmentGist(page);
  assert.match(g, /^主文：上訴駁回。／理由：二、本件經原審審理結果/);
  assert.doesNotMatch(g, /刑事訴訟法第377條|係屬二事/);
  assert.match(g, /本院認為：刑法第319條之3第4項後段將販賣/);
  assert.ok(g.length <= 920, g.length);
});

test('a judgment without the recital keeps its reasons as they are', () => {
  assert.equal(judgmentGist('<div class="htmlcontent"><div>主　文</div><div>原判決撤銷。</div><div>理　由</div><div>一、本件上訴人主張。</div></div>'), '主文：原判決撤銷。／理由：一、本件上訴人主張。');
});
