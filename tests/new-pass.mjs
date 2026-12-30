// A new pass the way a person makes one (eco.js create, Jay 11-14: a new
// 基本 pass needs a verified email): the code mailed to an address first,
// then the pass made with it. `post`: body → the handler's { status, data }.
let n = 0;
export async function newPass(post, deps, app, addr = `p${++n}@example.com`, extra = {}) {
  const box = [];
  const { sendMail, mailReady } = deps;
  deps.sendMail = async (env, mail) => void box.push(mail);
  deps.mailReady = () => true;
  try {
    const start = await post({ op: 'create-start', app, addr });
    if (start.status !== 200) return start;
    return await post({ op: 'create', app, addr, code: box.at(-1)?.code, name: '小明', ...extra });
  } finally {
    Object.assign(deps, { sendMail, mailReady });
  }
}

// A pass the owner handed out before 12-09 (none are made now, Jay: "remove hand-out pass
// feature"; the ones still in people's hands are replaced at their first sign-in, eco.js
// freshPass): its wallet written straight to the store. `write(id, payload)`. → its pass.
import { passKey, emptyWallet } from '../eco.js';
import { createHash, randomInt } from 'node:crypto';
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export async function handedOut(env, write, now = Date.now()) {
  const passcode = Array.from({ length: 10 }, () => ABC[randomInt(ABC.length)]).join('');
  const id = (await passKey(env, passcode)) || createHash('sha256').update(passcode).digest('hex');
  await write(id, JSON.stringify({ ...emptyWallet(now), v2: now, sec: { fresh: true } }));
  return passcode;
}
